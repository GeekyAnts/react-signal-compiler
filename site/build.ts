/**
 * Site build. Examples are compiled twice (React Compiler only, and signal
 * compiler + React Compiler) via a ?variant= query, each variant with its own
 * render counter. The page itself is compiled with the signal compiler too.
 *
 *   node --experimental-strip-types site/build.ts          build to site/dist
 */
import { build, type Plugin } from 'vite';
import { transformAsync, type PluginItem } from '@babel/core';
import { readFileSync, readdirSync, existsSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import signalCompiler, { formatReport } from '@react-signal-compiler/compiler';
import reactCompiler from 'babel-plugin-react-compiler';

const root = fileURLToPath(new URL('.', import.meta.url));
const EXTERNAL = ['react', 'react-dom', 'react-dom/client', 'react/jsx-runtime', 'react/jsx-dev-runtime', 'react/compiler-runtime', 'scheduler'] as const;
const examplesDir = join(root, 'src/examples');
const pkg = (name: string) => fileURLToPath(new URL(`../packages/${name}/src/index.ts`, import.meta.url));

async function compile(code: string, file: string, opts: { signals: boolean; rc: boolean; keepJsx?: boolean }) {
  const plugins: PluginItem[] = [];
  if (opts.signals) plugins.push([signalCompiler, {}]);
  if (opts.rc) plugins.push([reactCompiler, { target: '19' }]);
  plugins.push(opts.keepJsx ? '@babel/plugin-syntax-jsx' : ['@babel/plugin-transform-react-jsx', { runtime: 'automatic' }]);
  const result = await transformAsync(code, {
    filename: file,
    babelrc: false,
    configFile: false,
    retainLines: false,
    presets: opts.keepJsx ? [] : ['@babel/preset-typescript'],
    parserOpts: opts.keepJsx ? { plugins: ['typescript', 'jsx'] } : undefined,
    plugins,
  });
  return { code: result!.code!, report: (result!.metadata as any).signals };
}

const SNIPPETS: Record<string, string> = {
  counter: `import { useState } from 'react';

function Counter() {
  const [count, setCount] = useState(0);
  const doubled = count * 2;
  return (
    <button className={count > 5 ? 'hot' : ''} onClick={() => setCount(count + 1)}>
      {count} × 2 = {doubled}
    </button>
  );
}`,
  search: `import { useState } from 'react';

function Search({ items }) {
  const [query, setQuery] = useState('');
  const [focused, setFocused] = useState(false);
  const results = items.filter((i) => i.name.includes(query));
  if (!results.length) return <Empty />;
  return (
    <div className={focused ? 'focus' : ''}>
      <input
        value={query}
        onChange={(e) => setQuery(e.target.value)}
        onFocus={() => setFocused(true)}
        onBlur={() => setFocused(false)}
      />
      <List items={results} />
    </div>
  );
}`,
  props: `import { memo, useState } from 'react';

const Meter = memo(function Meter({ value, max = 10 }) {
  return <div className={value >= max ? 'meter full' : 'meter'} style={{ width: (value / max) * 100 }} />;
});

function Panel() {
  const [load, setLoad] = useState(0);
  return (
    <section>
      <button onClick={() => setLoad(load + 1)}>+1</button>
      <Meter value={load} />
    </section>
  );
}`,
  list: `import { memo, useState } from 'react';

const Row = memo(function Row({ item, selected, onSelect }) {
  return (
    <tr className={selected ? 'sel' : ''} onClick={() => onSelect(item.id)}>
      <td>{item.label}</td>
    </tr>
  );
});

function Table() {
  const [items, setItems] = useState([]);
  const [selected, setSelected] = useState(0);
  return (
    <tbody>
      {items.map((item) => (
        <Row key={item.id} item={item} selected={item.id === selected} onSelect={setSelected} />
      ))}
    </tbody>
  );
}`,
};

async function generateVirtual(): Promise<string> {
  const examples: Record<string, unknown> = {};
  for (const f of readdirSync(examplesDir).filter((f) => f.endsWith('.tsx'))) {
    const name = f.replace(/\.tsx$/, '');
    const source = readFileSync(join(examplesDir, f), 'utf8');
    const signals = await compile(source, join(examplesDir, f), { signals: true, rc: false, keepJsx: true });
    const both = await compile(source, join(examplesDir, f), { signals: true, rc: true, keepJsx: true });
    const rc = await compile(source, join(examplesDir, f), { signals: false, rc: true, keepJsx: true });
    examples[name] = { source, signals: signals.code, signalsRc: both.code, rc: rc.code, report: signals.report };
  }
  const snippets: Record<string, unknown> = {};
  for (const [name, source] of Object.entries(SNIPPETS)) {
    const out = await compile(source, `${name}.jsx`, { signals: true, rc: false, keepJsx: true });
    const reportText = `[rsc] ${name}.jsx\n${formatReport(out.report).replace(/^/gm, '  ')}`;
    snippets[name] = { source, compiled: out.code, report: out.report, reportText };
  }
  const read = (f: string) => (existsSync(f) ? JSON.parse(readFileSync(f, 'utf8')) : null);
  const bench = {
    normal: read(join(root, '../bench/results/latest.json')),
    throttled: read(join(root, '../bench/results/throttle4-latest.json')),
  };
  return `export const examples = ${JSON.stringify(examples)};\nexport const snippets = ${JSON.stringify(snippets)};\nexport const bench = ${JSON.stringify(bench)};`;
}

function sitePlugin(): Plugin {
  return {
    name: 'rsc-site',
    enforce: 'pre',
    resolveId(source, importer) {
      if (source === 'virtual:examples') return '\0virtual:examples';
      const variant = importer && /[?&]variant=(rc|signals)/.exec(importer)?.[1];
      if (variant && source === './track') return join(examplesDir, 'track.ts') + `?variant=${variant}`;
      return null;
    },
    load(id) {
      if (id === '\0virtual:examples') return generateVirtual();
      return null;
    },
    async transform(code, id) {
      const [file, query = ''] = id.split('?') as [string, string?];
      if (!file.endsWith('.tsx') || file.includes('/node_modules/') || file.includes('/packages/')) return null;
      const variant = /variant=(rc|signals)/.exec(query)?.[1];
      const isExample = file.startsWith(examplesDir);
      if (isExample && !variant) return null;
      const out = await compile(code, file, { signals: isExample ? variant === 'signals' : true, rc: true });
      return { code: out.code, map: null };
    },
  };
}

export async function buildSite(): Promise<void> {
  await build({
    root,
    configFile: false,
    logLevel: 'warn',
    mode: 'production',
    base: './',
    resolve: { alias: { '@react-signal-compiler/core': pkg('core'), '@react-signal-compiler/dom': pkg('dom'), '@react-signal-compiler/react': pkg('react') } },
    plugins: [sitePlugin()],
    build: {
      outDir: 'dist',
      emptyOutDir: true,
      minify: false,
      reportCompressedSize: false,
      modulePreload: { polyfill: false },
      rollupOptions: {
        // React, ReactDOM and scheduler load from jsDelivr through the import
        // map in index.html, so the published files are only this project's code.
        external: [...EXTERNAL],
        output: { entryFileNames: 'assets/app.js', chunkFileNames: 'assets/[name].js', assetFileNames: 'assets/[name][extname]' },
      },
    },
  });
  console.log('built site/dist');
}

if (process.argv[1] === fileURLToPath(import.meta.url)) await buildSite();

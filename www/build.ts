/**
 * Landing page build. The two demos are compiled twice (React Compiler
 * alone, and the signal compiler then React Compiler) through a ?variant=
 * query, each variant with its own render counter, so the page can run both
 * side by side. The page itself is plain React.
 *
 *   node --experimental-strip-types www/build.ts        build to www/dist
 */
import { build, type Plugin } from 'vite';
import { transformAsync, type PluginItem } from '@babel/core';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import signalCompiler from '@react-signal-compiler/compiler';
import reactCompiler from 'babel-plugin-react-compiler';

const root = fileURLToPath(new URL('.', import.meta.url));
const demos = join(root, 'src/demos');
const pkg = (name: string) => fileURLToPath(new URL(`../packages/${name}/src/index.ts`, import.meta.url));

/** Count renders without showing it in the source: __track('Name') at the top of every component. */
function trackRenders({ types: t }: { types: any }) {
  return {
    visitor: {
      Program: {
        enter(program: any, state: any) {
          // Counted per demo (the file name), so each demo shows its own renders.
          const demo = String(state.filename ?? '').split('/').pop()!.replace(/\.tsx$/, '');
          const add = (name: string | undefined, fn: any) => {
            if (!name || !/^[A-Z]/.test(name)) return;
            const body = fn.get('body');
            if (!body.isBlockStatement()) body.replaceWith(t.blockStatement([t.returnStatement(body.node)]));
            fn.get('body').unshiftContainer('body', t.expressionStatement(t.callExpression(t.identifier('__track'), [t.stringLiteral(demo)])));
          };
          program.traverse({
            FunctionDeclaration(p: any) {
              add(p.node.id?.name, p);
            },
            FunctionExpression(p: any) {
              add(p.node.id?.name, p);
            },
          });
          program.unshiftContainer(
            'body',
            t.importDeclaration([t.importSpecifier(t.identifier('__track'), t.identifier('track'))], t.stringLiteral('./track')),
          );
        },
      },
    },
  };
}

async function compile(code: string, file: string, opts: { signals: boolean; rc: boolean; track?: boolean; keepJsx?: boolean }) {
  const plugins: PluginItem[] = [];
  if (opts.track) plugins.push(trackRenders);
  if (opts.signals) plugins.push([signalCompiler, {}]);
  if (opts.rc) plugins.push([reactCompiler, { target: '19' }]);
  plugins.push(opts.keepJsx ? '@babel/plugin-syntax-jsx' : ['@babel/plugin-transform-react-jsx', { runtime: 'automatic' }]);
  const result = await transformAsync(code, {
    filename: file,
    babelrc: false,
    configFile: false,
    presets: opts.keepJsx ? [] : ['@babel/preset-typescript'],
    parserOpts: opts.keepJsx ? { plugins: ['typescript', 'jsx'] } : undefined,
    plugins,
  });
  return result!.code!;
}

async function virtualModule(): Promise<string> {
  const out: Record<string, { source: string; compiled: string }> = {};
  for (const name of ['thermostat', 'scoreboard']) {
    const file = join(demos, `${name}.tsx`);
    const source = readFileSync(file, 'utf8');
    out[name] = { source, compiled: await compile(source, file, { signals: true, rc: false, keepJsx: true }) };
  }
  const bench = JSON.parse(readFileSync(join(root, '../bench/results/latest.json'), 'utf8'));
  return `export const demos = ${JSON.stringify(out)};\nexport const bench = ${JSON.stringify(bench)};`;
}

function wwwPlugin(): Plugin {
  return {
    name: 'rsc-www',
    enforce: 'pre',
    resolveId(source, importer) {
      if (source === 'virtual:www') return '\0virtual:www';
      const variant = importer && /[?&]variant=(rc|signals)/.exec(importer)?.[1];
      if (variant && source === './track') return join(demos, 'track.ts') + `?variant=${variant}`;
      return null;
    },
    load(id) {
      return id === '\0virtual:www' ? virtualModule() : null;
    },
    async transform(code, id) {
      const [file, query = ''] = id.split('?') as [string, string?];
      if (!file.startsWith(demos) || !file.endsWith('.tsx')) return null;
      const variant = /variant=(rc|signals)/.exec(query)?.[1];
      if (!variant) return null;
      return { code: await compile(code, file, { signals: variant === 'signals', rc: true, track: true }), map: null };
    },
  };
}

export async function buildWww(): Promise<void> {
  await build({
    root,
    configFile: false,
    logLevel: 'warn',
    mode: 'production',
    base: './',
    resolve: { alias: { '@react-signal-compiler/core': pkg('core'), '@react-signal-compiler/dom': pkg('dom'), '@react-signal-compiler/react': pkg('react') } },
    plugins: [wwwPlugin()],
    build: { outDir: 'dist', emptyOutDir: true, reportCompressedSize: false },
  });
  console.log('built www/dist');
}

if (process.argv[1] === fileURLToPath(import.meta.url)) await buildWww();

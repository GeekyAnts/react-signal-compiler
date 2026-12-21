/**
 * Compile every example twice, React Compiler alone and React Signal
 * Compiler then React Compiler, into plain ES modules that Next.js bundles
 * like any other code. Also writes what the pages show: each example's
 * source, the compilers' output, the compiler's report, and the benchmark
 * results.
 *
 *   node --experimental-strip-types website/scripts/compile-examples.ts
 *
 * Output goes to website/generated (not committed). Each example, in each
 * build, imports its own copy of track.ts, so every pane counts only its own
 * renders. Examples that do not count renders themselves get a call added at
 * the top of each component, so the source they show stays clean.
 */
import { transformAsync, type PluginItem } from '@babel/core';
import { mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { basename, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import signalCompiler, { formatReport } from '@react-signal-compiler/compiler';
import reactCompiler from 'babel-plugin-react-compiler';

const root = fileURLToPath(new URL('..', import.meta.url));
const examplesDir = join(root, 'examples');
const out = join(root, 'generated');
const outExamples = join(out, 'examples');

/** Plain React (no compiler), React Compiler alone, and React Signal Compiler in front of it. */
type Variant = 'react' | 'rc' | 'signals';
const VARIANTS: Variant[] = ['react', 'rc', 'signals'];

/** rendered('Name') at the top of every component, imported from ./track. */
function countRenders({ types: t }: { types: any }) {
  return {
    visitor: {
      Program: {
        enter(program: any) {
          const add = (name: string | undefined, fn: any) => {
            if (!name || !/^[A-Z]/.test(name)) return;
            const body = fn.get('body');
            if (!body.isBlockStatement()) body.replaceWith(t.blockStatement([t.returnStatement(body.node)]));
            fn.get('body').unshiftContainer('body', t.expressionStatement(t.callExpression(t.identifier('__rendered'), [t.stringLiteral(name)])));
          };
          program.traverse({
            FunctionDeclaration: (p: any) => add(p.node.id?.name, p),
            FunctionExpression: (p: any) => add(p.node.id?.name, p),
          });
          program.unshiftContainer(
            'body',
            t.importDeclaration([t.importSpecifier(t.identifier('__rendered'), t.identifier('rendered'))], t.stringLiteral('./track')),
          );
        },
      },
    },
  };
}

/**
 * Component.displayName = 'Component' after every top-level component, so
 * the render highlights can name components after minification renames them.
 */
function nameComponents({ types: t }: { types: any }) {
  return {
    visitor: {
      Program: {
        exit(program: any) {
          for (const stmt of program.get('body')) {
            const decl = stmt.isExportNamedDeclaration() || stmt.isExportDefaultDeclaration() ? stmt.get('declaration') : stmt;
            const names: string[] = [];
            if (decl.isFunctionDeclaration() && /^[A-Z]/.test(decl.node.id?.name ?? '')) names.push(decl.node.id.name);
            if (decl.isVariableDeclaration()) {
              for (const d of decl.node.declarations) {
                if (d.id.type === 'Identifier' && /^[A-Z]/.test(d.id.name) && d.init && /CallExpression|FunctionExpression|ArrowFunctionExpression/.test(d.init.type)) names.push(d.id.name);
              }
            }
            for (const name of names) {
              const label = name.replace(/\$+$/, '');
              stmt.insertAfter(t.expressionStatement(t.assignmentExpression('=', t.memberExpression(t.identifier(name), t.identifier('displayName')), t.stringLiteral(label))));
            }
          }
        },
      },
    },
  };
}

async function compile(code: string, file: string, opts: { signals: boolean; rc: boolean; count?: boolean; keepJsx?: boolean }) {
  const plugins: PluginItem[] = [];
  if (!opts.keepJsx) plugins.push(nameComponents);
  if (opts.count) plugins.push(countRenders);
  if (opts.signals) plugins.push([signalCompiler, {}]);
  if (opts.rc) plugins.push([reactCompiler, { target: '19' }]);
  plugins.push(opts.keepJsx ? '@babel/plugin-syntax-jsx' : ['@babel/plugin-transform-react-jsx', { runtime: 'automatic' }]);
  const result = await transformAsync(code, {
    filename: file,
    babelrc: false,
    configFile: false,
    presets: opts.keepJsx ? [] : [['@babel/preset-typescript', {}]],
    parserOpts: opts.keepJsx ? { plugins: ['typescript', 'jsx'] } : undefined,
    plugins,
  });
  return { code: result!.code!, report: (result!.metadata as any).signals };
}

/** Point an example's local imports at the generated files. */
function relink(code: string, name: string, variant: Variant): string {
  return code
    .replace(/from (['"])\.\/track\1/g, `from './track.${name}.${variant}.js'`)
    .replace(/from (['"])\.\/players\1/g, `from './players.js'`);
}

rmSync(out, { recursive: true, force: true });
mkdirSync(outExamples, { recursive: true });

const trackSource = readFileSync(join(examplesDir, 'track.ts'), 'utf8');
const trackJs = (await compile(trackSource, join(examplesDir, 'track.ts'), { signals: false, rc: false })).code;
const playersSource = readFileSync(join(examplesDir, 'players.ts'), 'utf8');
writeFileSync(join(outExamples, 'players.js'), (await compile(playersSource, join(examplesDir, 'players.ts'), { signals: false, rc: false })).code);

const names = readdirSync(examplesDir)
  .filter((f) => f.endsWith('.tsx'))
  .map((f) => basename(f, '.tsx'))
  .sort();

const data: Record<string, unknown> = {};
const loaders: string[] = [];
for (const name of names) {
  const file = join(examplesDir, `${name}.tsx`);
  const source = readFileSync(file, 'utf8');
  const count = !/from ['"]\.\/track['"]/.test(source);
  for (const variant of VARIANTS) {
    const { code } = await compile(source, file, { signals: variant === 'signals', rc: variant !== 'react', count });
    writeFileSync(join(outExamples, `${name}.${variant}.js`), relink(code, name, variant));
    writeFileSync(join(outExamples, `track.${name}.${variant}.js`), trackJs);
  }
  const signals = await compile(source, file, { signals: true, rc: false, keepJsx: true });
  const signalsRc = await compile(source, file, { signals: true, rc: true, keepJsx: true });
  const rc = await compile(source, file, { signals: false, rc: true, keepJsx: true });
  data[name] = {
    source,
    signals: signals.code,
    signalsRc: signalsRc.code,
    rc: rc.code,
    report: signals.report,
    reportText: `[react-signal-compiler] ${name}.tsx\n${formatReport(signals.report).replace(/^/gm, '  ')}`,
  };
  const load = (v: Variant) =>
    `() => Promise.all([import('./examples/${name}.${v}.js'), import('./examples/track.${name}.${v}.js')]) as Promise<[ExampleModule, TrackModule]>`;
  loaders.push(`  ${JSON.stringify(name)}: { react: ${load('react')}, rc: ${load('rc')}, signals: ${load('signals')} },`);
}

writeFileSync(join(out, 'examples.json'), JSON.stringify(data));
writeFileSync(join(out, 'bench.json'), readFileSync(join(root, '../bench/results/latest.json')));
writeFileSync(
  join(out, 'registry.ts'),
  `// Generated by scripts/compile-examples.ts. Each example in both builds, with its render counter.
import type { ComponentType } from 'react';

export type ExampleModule = { default?: ComponentType; App?: ComponentType; driver?: { step?: (i: number) => void } };
export type TrackModule = {
  snapshot(): { total: number; byName: Record<string, number> };
  resetCounts(): void;
  onRender(listener: () => void): () => void;
};
/** The builds shown side by side. */
export type Variant = 'rc' | 'signals';
/** Every build: plain React is only mounted, hidden, for timed tests. */
export type BuildName = 'react' | Variant;

export const loaders: Record<string, Record<BuildName, () => Promise<[ExampleModule, TrackModule]>>> = {
${loaders.join('\n')}
};
`,
);
console.log(`compiled ${names.length} examples into website/generated`);

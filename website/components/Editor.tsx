'use client';
// Compile a component in the browser with Babel standalone and React Signal
// Compiler, then run plain React and the signal build side by side, counting
// renders. React Compiler is left out here to keep the download small.
import { useEffect, useRef, useState, type ComponentType } from 'react';
import * as React from 'react';
import * as ReactDOM from 'react-dom';
import * as ReactDOMClient from 'react-dom/client';
import * as jsxRuntime from 'react/jsx-runtime';
import * as signalRuntime from '@react-signal-compiler/react';
import signalCompiler from '@react-signal-compiler/compiler';
import type { Report } from '@/lib/data';
import { CopyButton } from './CopyButton';
import { highlight } from './highlight';
import { fmtInt } from './run';
import { ReportTable } from './ReportTable';
import { HighlightToggle } from './RenderHighlights';
import { renderedIn, watchWrites } from '@/lib/highlights';

const STARTER = `import { useState } from 'react';

// Edit me, then press Compile and run.
export default function App() {
  const [count, setCount] = useState(0);
  const [hover, setHover] = useState(false);
  const [items, setItems] = useState(['apples', 'pears']);
  const total = count * 3;
  return (
    <div>
      <button
        className={hover ? 'hot' : ''}
        onMouseEnter={() => setHover(true)}
        onMouseLeave={() => setHover(false)}
        onClick={() => setCount(count + 1)}
      >
        Clicked {count} times, total {total}
      </button>
      <button onClick={() => setItems([...items, 'item ' + items.length])}>Add item</button>
      <ul>
        {items.map((item) => <li key={item}>{item}</li>)}
      </ul>
    </div>
  );
}`;

type Babel = { transform(code: string, options: object): { code?: string | null; metadata?: unknown } };
const BABEL_URL = 'https://cdn.jsdelivr.net/npm/@babel/standalone@8.1.9/babel.min.js';
let babelPromise: Promise<Babel> | null = null;

/** Babel standalone (2.3 MB) loads from jsDelivr the first time the editor compiles. */
const loadBabel = () =>
  (babelPromise ??= new Promise<Babel>((resolve, reject) => {
    const script = document.createElement('script');
    script.src = BABEL_URL;
    script.onload = () => resolve((window as unknown as { Babel: Babel }).Babel);
    script.onerror = () => {
      babelPromise = null;
      reject(new Error('Could not load Babel from cdn.jsdelivr.net.'));
    };
    document.head.appendChild(script);
  }));

/** __track('Name') at the top of every capitalized function, so renders can be counted. */
function trackPlugin({ types: t }: { types: any }) {
  const add = (name: string | undefined, path: any) => {
    if (!name || !/^[A-Z]/.test(name)) return;
    const body = path.get('body');
    if (!body.isBlockStatement()) body.replaceWith(t.blockStatement([t.returnStatement(body.node)]));
    path.get('body').unshiftContainer('body', t.expressionStatement(t.callExpression(t.identifier('__track'), [t.stringLiteral(name)])));
  };
  return {
    visitor: {
      Program(program: any) {
        program.traverse({
          FunctionDeclaration(path: any) {
            add(path.node.id?.name, path);
          },
          'ArrowFunctionExpression|FunctionExpression'(path: any) {
            const parent = path.parentPath;
            const name = parent.isVariableDeclarator()
              ? parent.node.id.name
              : parent.isCallExpression() && parent.parentPath.isVariableDeclarator()
                ? parent.parentPath.node.id.name
                : path.node.id?.name;
            add(name, path);
          },
        });
      },
    },
  };
}

interface Built {
  plain: string;
  signals: string;
  shown: string;
  report: Report;
}

async function build(source: string): Promise<Built> {
  const Babel = await loadBabel();
  const common = { filename: 'App.tsx', presets: ['typescript', ['react', { runtime: 'automatic' }]] };
  const run = (plugins: unknown[]) => Babel.transform(source, { ...common, plugins: [trackPlugin, ...plugins, 'transform-modules-commonjs'] });
  const signals = run([[signalCompiler, {}]]);
  const plain = run([]);
  const shown = Babel.transform(source, { filename: 'App.tsx', parserOpts: { plugins: ['jsx', 'typescript'] }, plugins: [[signalCompiler, {}]] });
  return {
    plain: plain.code!,
    signals: signals.code!,
    shown: shown.code!,
    report: ((signals.metadata as { signals?: Report })?.signals ?? { components: [] }) as Report,
  };
}

const MODULES: Record<string, unknown> = {
  react: React,
  'react-dom': ReactDOM,
  'react-dom/client': ReactDOMClient,
  'react/jsx-runtime': jsxRuntime,
  'react/jsx-dev-runtime': jsxRuntime,
  '@react-signal-compiler/react': signalRuntime,
};

/** Run compiled CommonJS code and return its default export. */
function evaluate(code: string, track: (name: string) => void): ComponentType {
  const module = { exports: {} as Record<string, any> };
  const require = (id: string) => {
    if (!(id in MODULES)) throw new Error(`Only react, react-dom and @react-signal-compiler/react can be imported here (got "${id}").`);
    return MODULES[id];
  };
  new Function('require', 'module', 'exports', '__track', code)(require, module, module.exports, track);
  const App = module.exports.default ?? module.exports.App;
  if (typeof App !== 'function') throw new Error('Export a component: export default function App() { … }');
  return App;
}

type Counter = { count: number; onRender?: () => void };

function LivePane({ title, ours, App, counter }: { title: string; ours?: boolean; App: ComponentType; counter: Counter }) {
  const ref = useRef<HTMLDivElement>(null);
  const body = useRef<HTMLDivElement>(null);
  useEffect(() => (ours ? watchWrites(body.current!) : undefined), [ours]);
  useEffect(() => {
    counter.onRender = () => renderedIn(body.current);
  }, [counter]);
  const [renders, setRenders] = useState(0);
  useEffect(() => {
    counter.count = 0;
    const root = ReactDOMClient.createRoot(ref.current!);
    root.render(<App />);
    return () => {
      setTimeout(() => root.unmount());
    };
  }, [App, counter]);
  useEffect(() => {
    const id = setInterval(() => setRenders(counter.count), 200);
    return () => clearInterval(id);
  }, [counter]);
  return (
    <div className={ours ? 'pane ours' : 'pane'}>
      <div className="pane-head">
        <span className="name"><i />{title}</span>
        <span className="metric">
          <b>{fmtInt(renders)}</b> renders
        </span>
      </div>
      <div ref={body} className="pane-body scroll editor-output" data-highlight="" data-writes={ours ? '' : undefined}>
        <div ref={ref} />
      </div>
    </div>
  );
}

export function Editor() {
  const [source, setSource] = useState(STARTER);
  const [built, setBuilt] = useState<Built | null>(null);
  const [apps, setApps] = useState<{ plain: ComponentType; signals: ComponentType } | null>(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [view, setView] = useState<'report' | 'output'>('report');
  const counters = useRef<{ plain: Counter; signals: Counter }>({ plain: { count: 0 }, signals: { count: 0 } });

  const compileAndRun = async () => {
    setBusy(true);
    setError('');
    try {
      const result = await build(source);
      const tick = (c: Counter) => () => {
        c.count++;
        c.onRender?.();
      };
      const plain = evaluate(result.plain, tick(counters.current.plain));
      const signals = evaluate(result.signals, tick(counters.current.signals));
      setBuilt(result);
      setApps({ plain, signals });
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    }
    setBusy(false);
  };

  return (
    <section className="editor">
      <div className="panel">
        <div className="panel-head">
          <label htmlFor="editor-source">App.tsx</label>
          <button type="button" onClick={() => setSource(STARTER)}>Reset</button>
        </div>
        <textarea id="editor-source" spellCheck={false} value={source} onChange={(e) => setSource(e.target.value)} />
      </div>
      <div className="editor-actions">
        <button type="button" className="btn primary" onClick={compileAndRun} disabled={busy}>
          {busy ? 'Compiling…' : 'Compile and run'}
        </button>
        <HighlightToggle />
        <span>Import from react only, and export your component as the default.</span>
      </div>
      {error && <p className="error">{error}</p>}
      {apps && built && (
        <>
          <div className="runner">
            <div className="runner-panes">
              <LivePane title="Plain React" App={apps.plain} counter={counters.current.plain} />
              <LivePane title="With React Signal Compiler" ours App={apps.signals} counter={counters.current.signals} />
            </div>
          </div>
          <div className="codetabs">
            <div className="segmented" role="tablist">
              <button type="button" role="tab" aria-selected={view === 'report'} onClick={() => setView('report')}>
                What the compiler decided
              </button>
              <button type="button" role="tab" aria-selected={view === 'output'} onClick={() => setView('output')}>
                Compiler output
              </button>
            </div>
            {view === 'report' ? (
              <ReportTable report={built.report} />
            ) : (
              <div className="panel tall">
                <div className="panel-head">
                  <span>after @react-signal-compiler/compiler</span>
                  <CopyButton text={built.shown} />
                </div>
                <pre dangerouslySetInnerHTML={{ __html: highlight(built.shown) }} />
              </div>
            )}
          </div>
        </>
      )}
    </section>
  );
}

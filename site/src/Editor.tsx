// "Try your own code": compile a component in the browser with Babel
// standalone and the signal compiler, then run plain React and the signal
// build side by side. Render counts are added automatically.
import { useEffect, useRef, useState, type ComponentType } from 'react';
import * as React from 'react';
import * as ReactDOM from 'react-dom';
import * as ReactDOMClient from 'react-dom/client';
import * as jsxRuntime from 'react/jsx-runtime';
import * as signalRuntime from '@react-signal-compiler/react';
import signalCompiler from '@react-signal-compiler/compiler';
import { Code, ReportTable, type Report } from './ui';

const STARTER = `import { useState } from 'react';

// Edit me, then press Compile and run.
export default function App() {
  const [count, setCount] = useState(0);
  const [hover, setHover] = useState(false);
  const [items, setItems] = useState(['apples', 'pears']);
  const total = count * 3;
  return (
    <div style={{ padding: 8 }}>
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

/** Adds __track('Name') to the top of every capitalized function, so renders can be counted. */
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
            const name = parent.isVariableDeclarator() ? parent.node.id.name : parent.isCallExpression() && parent.parentPath.isVariableDeclarator() ? parent.parentPath.node.id.name : path.node.id?.name;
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
  const common = {
    filename: 'App.tsx',
    presets: ['typescript', ['react', { runtime: 'automatic' }]],
  };
  const run = (plugins: unknown[]) =>
    Babel.transform(source, { ...common, plugins: [trackPlugin, ...plugins, 'transform-modules-commonjs'] } as any);
  const signals = run([[signalCompiler, {}]]);
  const plain = run([]);
  const shown = Babel.transform(source, { filename: 'App.tsx', parserOpts: { plugins: ['jsx', 'typescript'] }, plugins: [[signalCompiler, {}]] } as any);
  return {
    plain: plain.code!,
    signals: signals.code!,
    shown: shown.code!,
    report: ((signals.metadata as any)?.rsc ?? { components: [] }) as Report,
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

let evalId = 0;

/** Run CommonJS code through an inline script (the page may not allow eval). */
function evaluate(code: string, track: (name: string) => void): ComponentType {
  const key = `__rscEval${++evalId}`;
  let factory: ((...args: unknown[]) => void) | null = null;
  (window as any)[key] = (fn: (...args: unknown[]) => void) => {
    factory = fn;
  };
  const script = document.createElement('script');
  script.textContent = `window.${key}(function (require, module, exports, __track) {\n${code}\n});`;
  document.head.appendChild(script);
  script.remove();
  delete (window as any)[key];
  if (!factory) throw new Error('The compiled code did not run. Check the browser console for a syntax error.');
  const module = { exports: {} as Record<string, any> };
  const require = (id: string) => {
    if (!(id in MODULES)) throw new Error(`Only react, react-dom and @react-signal-compiler/react can be imported here (got "${id}").`);
    return MODULES[id];
  };
  (factory as (...args: unknown[]) => void)(require, module, module.exports, track);
  const App = module.exports.default ?? module.exports.App;
  if (typeof App !== 'function') throw new Error('Export a component: export default function App() { … }');
  return App;
}

function LivePane({ title, ours, App, counter }: { title: string; ours?: boolean; App: ComponentType | null; counter: { count: number } }) {
  const ref = useRef<HTMLDivElement>(null);
  const [renders, setRenders] = useState(0);
  useEffect(() => {
    if (!App) return;
    counter.count = 0;
    const root = ReactDOMClient.createRoot(ref.current!);
    root.render(<App />);
    return () => {
      setTimeout(() => root.unmount(), 0);
    };
  }, [App, counter]);
  useEffect(() => {
    const id = setInterval(() => setRenders(counter.count), 200);
    return () => clearInterval(id);
  }, [counter]);
  return (
    <div className={ours ? 'pane ours' : 'pane'}>
      <header>
        <h3>{title}</h3>
      </header>
      <div className="stats">
        <div className="stat">
          <b>{renders.toLocaleString('en-US')}</b>
          <span>component renders</span>
        </div>
        <div className="stat">
          <b>{ours ? 'signals' : 'useState'}</b>
          <span>state</span>
        </div>
      </div>
      <div className="body">
        <div ref={ref} />
      </div>
    </div>
  );
}

const hot = () => (window as { claude?: { hot?: { data?: { source?: string }; snapshot?: (fn: () => unknown) => void } } }).claude?.hot;

export function Editor() {
  // Keep what the reader typed across a republish of the page.
  const [source, setSource] = useState(() => hot()?.data?.source ?? STARTER);
  useEffect(() => {
    hot()?.snapshot?.(() => ({ source }));
  }, [source]);
  const [built, setBuilt] = useState<Built | null>(null);
  const [apps, setApps] = useState<{ plain: ComponentType; signals: ComponentType } | null>(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [view, setView] = useState<'report' | 'output'>('report');
  const counters = useRef({ plain: { count: 0 }, signals: { count: 0 } });

  const compileAndRun = async () => {
    setBusy(true);
    setError('');
    try {
      const result = await build(source);
      const plain = evaluate(result.plain, (/* name */) => void counters.current.plain.count++);
      const signals = evaluate(result.signals, () => void counters.current.signals.count++);
      setBuilt(result);
      setApps({ plain, signals });
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    }
    setBusy(false);
  };

  return (
    <div className="editor">
      <h3 style={{ marginTop: 32 }}>Try your own component</h3>
      <p className="muted" style={{ marginTop: 6 }}>
        Compiled in your browser with Babel and the signal compiler (React Compiler is left out here to keep the download
        small). Import from react only; export your component as the default.
      </p>
      <textarea
        id="editor-source"
        className="source"
        spellCheck={false}
        value={source}
        onChange={(e) => setSource(e.target.value)}
        aria-label="Component source"
      />
      <div className="controls">
        <button className="btn primary" onClick={compileAndRun} disabled={busy}>
          {busy ? 'Compiling…' : 'Compile and run'}
        </button>
        <button className="btn" onClick={() => setSource(STARTER)}>Reset the code</button>
      </div>
      {error && <p className="error">{error}</p>}
      {apps && (
        <>
          <div className="versus">
            <LivePane title="Plain React" App={apps.plain} counter={counters.current.plain} />
            <LivePane title="Signal compiler" ours App={apps.signals} counter={counters.current.signals} />
          </div>
          <div className="subtabs" role="tablist">
            <button role="tab" aria-selected={view === 'report'} onClick={() => setView('report')}>What the compiler decided</button>
            <button role="tab" aria-selected={view === 'output'} onClick={() => setView('output')}>Compiler output</button>
          </div>
          {view === 'report' ? <ReportTable report={built!.report} /> : <Code label="after @react-signal-compiler/compiler" code={built!.shown} />}
        </>
      )}
    </div>
  );
}

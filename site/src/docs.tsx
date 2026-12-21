// Library-page sections: getting started, diagrams, API reference, FAQ.
import { Code } from './ui';

export const REPO = 'https://github.com/GeekyAnts/react-signal-compiler';

// ---------------------------------------------------------------------------
// Getting started

const CLONE = `git clone ${REPO}.git
cd react-signal-compiler
pnpm install
pnpm test                          # 268 tests
pnpm --dir examples/ops-console dev  # example app`;

const VITE = `// vite.config.ts
import { defineConfig } from 'vite';
import rsc from '@react-signal-compiler/vite';

export default defineConfig({
  plugins: [
    rsc({
      signals: { report: 'summary' }, // compiler options, or true
      reactCompiler: true,            // run React Compiler after it
    }),
  ],
});`;

const BABEL = `// babel.config.js: the signal compiler must run first
module.exports = {
  plugins: [
    ['@react-signal-compiler/compiler', { report: 'summary' }],
    ['babel-plugin-react-compiler', { target: '19' }],
  ],
};`;

export function GetStarted({ reportText }: { reportText: string }) {
  return (
    <section className="band" id="start">
      <div className="wrap">
        <h2>Get started</h2>
        <p className="lede" style={{ marginTop: 14 }}>
          The packages are not on npm yet: this is a research prototype, and the names (<code>@react-signal-compiler/*</code>) are
          placeholders. Clone the repository to try it; the workspace links everything.
        </p>
        <div className="split">
          <Code label="terminal" code={CLONE} plain />
          <div className="facts-list">
            <h3>Requirements</h3>
            <ul>
              <li>React 19 and React DOM: the bindings write DOM nodes, so this is web only.</li>
              <li>Babel 8 for the compiler (it runs inside Vite through <code>@react-signal-compiler/vite</code>).</li>
              <li>React Compiler 1.0 is optional but recommended; the two are built to stack.</li>
              <li>No changes to your components. Opt files or components out with <code>'use no signals'</code>.</li>
            </ul>
          </div>
        </div>
        <h3>Add it to a build</h3>
        <div className="split">
          <Code label="vite.config.ts" code={VITE} />
          <Code label="babel.config.js" code={BABEL} />
        </div>
        <h3>See what it decided</h3>
        <p style={{ marginTop: 8 }}>
          With <code>report: 'summary'</code> the compiler prints, per component, what each piece of state became and,
          when it falls back to React, the rule and line that caused it. This is its real output for the keyed-list
          snippet further down:
        </p>
        <Code label="build output" code={reportText} plain />
      </div>
    </section>
  );
}

// ---------------------------------------------------------------------------
// Diagrams

/** Build time and runtime, as two rows of boxes. */
export function Architecture() {
  const build: [string, string][] = [
    ['Your components', 'Unchanged .tsx with useState, props, map(), handlers'],
    ['@react-signal-compiler/compiler', 'Classifies every read; turns state into signals, emits bindings, lifts list rows, tracks what React needs'],
    ['React Compiler', 'Memoizes whatever still re-renders, exactly as it would the original'],
    ['JSX, bundler', 'Ordinary output: React elements and hooks, plus imports from @react-signal-compiler/react'],
  ];
  return (
    <figure className="diagram arch" aria-label="How the signal compiler fits into a build and into the browser">
      <p className="lane-label">At build time</p>
      <ol className="flow">
        {build.map(([title, body], i) => (
          <li key={title} className={i === 1 ? 'node ours' : 'node'}>
            <b>{title}</b>
            <span>{body}</span>
          </li>
        ))}
      </ol>
      <p className="lane-label">In the browser</p>
      <div className="runtime">
        <div className="node ours wide">
          <b>@react-signal-compiler/react runtime, 10 KB gzipped</b>
          <span>Signals with React’s snapshot semantics · bindings · $For · keyed selectors · flushes timed with React</span>
        </div>
        <div className="paths">
          <div className="path">
            <span className="via">most updates</span>
            <div className="node">
              <b>DOM</b>
              <span>Text, attributes and styles written directly, with React DOM’s rules</span>
            </div>
          </div>
          <div className="path">
            <span className="via">values React still needs, rows added or moved</span>
            <div className="node">
              <b>React</b>
              <span>Renders only the components that track a changed value, then reconciles and commits</span>
            </div>
          </div>
        </div>
      </div>
      <figcaption>Components stay ordinary React components. The compiler only changes where a value goes after it changes.</figcaption>
    </figure>
  );
}

/** One click, from handler to paint. */
export function UpdateFlow() {
  const cols: { title: string; signals: string[]; react: string[] }[] = [
    {
      title: 'During the event',
      signals: ['setCount(count + 1) queues the update', 'the handler still reads the old value, as in React'],
      react: ['setQuery(…) on React state queues a render as usual'],
    },
    {
      title: 'Same task, before paint',
      signals: ['commit every queued value', 'bindings write text, attributes, styles', 'trackers are told; $For diffs arrays', 'layout effects'],
      react: ['renders what tracks a changed value, seeing every update of the event', 'commits, restores controlled inputs'],
    },
    {
      title: 'After paint',
      signals: ['passive effects'],
      react: ['passive effects'],
    },
  ];
  return (
    <figure className="diagram timeline" aria-label="What happens after a click, in order">
      <div className="tl-grid">
        <span />
        {cols.map((c) => (
          <b key={c.title} className="tl-head">{c.title}</b>
        ))}
        <b className="tl-lane">Signals</b>
        {cols.map((c) => (
          <ol key={c.title} className="tl-cell ours">
            {c.signals.map((s) => <li key={s}>{s}</li>)}
          </ol>
        ))}
        <b className="tl-lane">React</b>
        {cols.map((c) => (
          <ol key={c.title} className="tl-cell">
            {c.react.map((s) => <li key={s}>{s}</li>)}
          </ol>
        ))}
      </div>
      <figcaption>
        During a click or keypress the flush runs as part of React’s own synchronous work, so bound DOM and React-rendered DOM
        land in the same frame, and an input is never written twice. Outside events, flushes go through React’s scheduler.
      </figcaption>
    </figure>
  );
}

/** $For diffing a new array by key. */
export function ForDiagram() {
  const before = ['a', 'b', 'c', 'd'];
  const after: { key: string; kind: 'same' | 'changed' | 'moved' | 'new'; note: string }[] = [
    { key: 'a', kind: 'same', note: 'same item, same place: nothing runs' },
    { key: 'c′', kind: 'changed', note: 'new object: its row’s bindings update' },
    { key: 'b', kind: 'moved', note: 'moved: React moves the row' },
    { key: 'd', kind: 'same', note: 'unchanged: nothing runs' },
    { key: 'e', kind: 'new', note: 'new key: React mounts a row' },
  ];
  return (
    <figure className="diagram fordiag" aria-label="How $For handles a new array">
      <div className="for-row">
        <span className="for-label">before</span>
        {before.map((k) => (
          <span key={k} className="chip">{k}</span>
        ))}
      </div>
      <div className="for-row">
        <span className="for-label">after</span>
        {after.map((x) => (
          <span key={x.key} className={`chip ${x.kind}`}>
            {x.key}
            <small>{x.note}</small>
          </span>
        ))}
      </div>
      <figcaption>
        setItems(next) with c replaced by a new object, b and c swapped, and e added. Rows never re-render for an item
        change; only adding, removing or moving rows goes through React, which reuses the cached row elements.
      </figcaption>
    </figure>
  );
}

// ---------------------------------------------------------------------------
// API reference

const COMPILER_OPTIONS: [string, string, string][] = [
  ['include', 'string[]', 'Globs matched against the file path. Default: every file the plugin sees.'],
  ['exclude', 'string[]', 'Globs to skip.'],
  ['callbackIdentity', "'stable' | 'strict'", "'stable' (default) treats on* callbacks passed to components as handlers, so they read the committed value and keep their identity. 'strict' keeps React’s identity-changes-with-state behaviour by leaving that state to React."],
  ['batchHandlers', 'boolean', 'Wrap host event handlers so their updates commit when they return. Off by default: React Compiler stops optimizing components whose wrapped handlers touch refs.'],
  ['report', "'off' | 'summary' | 'verbose'", 'Print what was decided. The report is always attached to Babel’s file metadata as rsc.'],
  ['runtimeModule', 'string', "The module compiled code imports from. Default '@react-signal-compiler/react'."],
];

const VITE_OPTIONS: [string, string, string][] = [
  ['signals', 'boolean | CompilerOptions', 'Run the signal compiler, with these options. Default true.'],
  ['reactCompiler', 'boolean', 'Run babel-plugin-react-compiler after it. Default true.'],
  ['include', 'RegExp', 'Files to compile. Default /\\.[jt]sx$/, outside node_modules.'],
  ['onReport', '(report) => void', 'Receives each file’s report.'],
];

const HATCHES: [string, string][] = [
  ["'use no signals'", 'At the top of a file or a function body: compile nothing there.'],
  ['/* @rsc-skip */', 'Before a component: leave it alone.'],
  ['/* @rsc-track */', 'Before a useState: keep that state in React.'],
  ['RSC_DISABLE=1', 'Environment variable: the plugin does nothing, for bisecting.'],
];

const RUNTIME: [string, string][] = [
  ['useSignalState(init)', 'useState whose value lives in a signal: [signal, setter]. The setter queues, as React’s does.'],
  ['useComputed(fn)', 'A computed per component instance that always runs the latest closure.'],
  ['useBind([groups])', 'Bindings for every bound element of a component. Returns [epoch, ref0, ref1, …].'],
  ['bound(epoch, value)', 'A bound element’s vdom value; the epoch makes React Compiler recompute it after direct writes.'],
  ['useTracked(value)', 'A signal (or plain value) read as a value, re-rendering when it changes.'],
  ['useTrackedComputed(fn)', 'Narrow tracking: re-render only when fn’s result changes.'],
  ['useSignalProps(…props)', 'Row components: props that may be signals, read on the render path.'],
  ['readProp / peekProp', 'A prop that may be a signal, read tracked or untracked.'],
  ['markSignalAware(C, props)', 'Lists the props a compiled component accepts as signals; acceptsSignal(C, prop) checks it.'],
  ['$For', 'Keyed list: each, getKey, row (or component + rowProps), props.'],
  ['is(signal, key) / pick(signal, key)', 'Keyed selector and keyed projection: notify only the keys whose answer changed.'],
  ['batch, flushSync, createSignal, computed, effect', 'The signal core, for tests and experiments.'],
];

function RefTable({ head, rows }: { head: string[]; rows: string[][] }) {
  return (
    <div className="scroll">
      <table className="data api">
        <thead>
          <tr>
            {head.map((h) => (
              <th key={h}>{h}</th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((r) => (
            <tr key={r[0]}>
              {r.map((c, i) => (
                <td key={i}>{i === 0 || (i === 1 && r.length === 3) ? <code>{c}</code> : c}</td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

export function Api() {
  return (
    <section className="band" id="api">
      <div className="wrap">
        <h2>API</h2>
        <p className="lede" style={{ marginTop: 14 }}>
          You configure a build, not your components. The runtime exports are listed so that compiled output can be read;
          they are not a stable public API.
        </p>
        <h3 style={{ marginTop: 24 }}>@react-signal-compiler/compiler options</h3>
        <RefTable head={['Option', 'Type', 'What it does']} rows={COMPILER_OPTIONS} />
        <h3 style={{ marginTop: 28 }}>@react-signal-compiler/vite options</h3>
        <RefTable head={['Option', 'Type', 'What it does']} rows={VITE_OPTIONS} />
        <h3 style={{ marginTop: 28 }}>Escape hatches</h3>
        <RefTable head={['Write', 'Effect']} rows={HATCHES} />
        <h3 style={{ marginTop: 28 }}>What compiled code imports from @react-signal-compiler/react</h3>
        <RefTable head={['Export', 'Role']} rows={RUNTIME} />
      </div>
    </section>
  );
}

// ---------------------------------------------------------------------------
// FAQ

const FAQ: [string, string][] = [
  ['Do I have to change my code?', 'No. The compiler reads ordinary components. Where it cannot prove a read is safe to serve without a render, it leaves that state to React, and the component behaves exactly as before.'],
  ['Will it make my app faster?', 'Where updates touch little of what is on screen (a selection, a few edited items, a clock or a progress bar in a big component, one field of a big form) it does less JavaScript than React Compiler, sometimes several times less. Where screens mostly mount and unmount, it does more. The benchmarks show both.'],
  ['Does it need React Compiler?', 'No. It runs on its own, and the tests include a build with only the signal compiler. It is designed to run first and leave React Compiler to memoize whatever still re-renders, and the benchmarks compare against that combination.'],
  ['How do I know it did not change behaviour?', 'Twenty fixture apps run through the same interactions compiled five ways, and the DOM must match plain React after every step, with and without StrictMode, after server rendering and hydration. Known, documented differences are listed under Gotchas; anything else is a bug.'],
  ['Why does my component still re-render?', 'Turn on report: "summary". Every state that stays in React comes with the rule and the line that caused it: a bare value choosing elements, an effect dependency, an argument to a hook, a key, a spread.'],
  ['Does it work with server rendering?', 'Yes. Server HTML is byte-for-byte the same as without the compiler, and hydration attaches the bindings afterwards.'],
  ['React Native? Server Components?', 'No. Bindings write DOM nodes, React Native has no public way to set a view’s prop without a commit, and Server Components have no state to bind.'],
  ['How is it different from Preact Signals, Legend-State or Solid?', 'Those give you signals to write by hand, or a different renderer. This keeps useState code and React’s renderer, and decides per read, at build time, what can skip a render. It also keeps React’s snapshot semantics in handlers.'],
  ['Can I use it in production?', 'Not yet. It is a research prototype: not on npm, no shadow verification, no context support, and flush timing relies on React internals that are not public.'],
];

export function Faq() {
  return (
    <section className="band" id="faq">
      <div className="wrap">
        <h2>Questions</h2>
        <div className="faq">
          {FAQ.map(([q, a]) => (
            <details key={q}>
              <summary>{q}</summary>
              <p>{a}</p>
            </details>
          ))}
        </div>
      </div>
    </section>
  );
}

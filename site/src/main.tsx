import { useEffect, useRef, useState, type ComponentType } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { flushSync } from 'react-dom';
import { flushSync as flushSignals } from '@react-signal-compiler/react';
// @ts-expect-error virtual module generated at build time
import { examples, snippets, bench } from 'virtual:examples';
import { Code, ReportTable } from './ui';
import { Editor } from './Editor';
import { Api, Architecture, Faq, ForDiagram, GetStarted, REPO, UpdateFlow } from './docs';
import './styles.css';

type ExampleModule = { App: ComponentType; driver: { step?: (i: number) => void } };
type TrackModule = { snapshot(): { total: number; byName: Record<string, number> }; resetCounts(): void };
type Variant = 'rc' | 'signals';

const rcModules = import.meta.glob<ExampleModule>('./examples/*.tsx', { query: { variant: 'rc' }, eager: true });
const sigModules = import.meta.glob<ExampleModule>('./examples/*.tsx', { query: { variant: 'signals' }, eager: true });
const rcTrack = Object.values(import.meta.glob<TrackModule>('./examples/track.ts', { query: { variant: 'rc' }, eager: true }))[0]!;
const sigTrack = Object.values(import.meta.glob<TrackModule>('./examples/track.ts', { query: { variant: 'signals' }, eager: true }))[0]!;

const moduleFor = (variant: Variant, name: string) => (variant === 'rc' ? rcModules : sigModules)[`./examples/${name}.tsx`]!;
const trackFor = (variant: Variant) => (variant === 'rc' ? rcTrack : sigTrack);

const TESTS = 268;

// ---------------------------------------------------------------------------
// Running examples

/** Mount an example into its own React root, so each pane is isolated. */
function Mount({ variant, name }: { variant: Variant; name: string }) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const App = moduleFor(variant, name).App;
    const root: Root = createRoot(ref.current!);
    root.render(<App />);
    return () => {
      setTimeout(() => root.unmount(), 0);
    };
  }, [variant, name]);
  return <div ref={ref} />;
}

/** One update, forced to finish synchronously; returns milliseconds. */
function timedStep(variant: Variant, name: string, i: number): number {
  const driver = moduleFor(variant, name).driver;
  const t0 = performance.now();
  flushSync(() => {
    driver.step?.(i);
    flushSignals();
  });
  return performance.now() - t0;
}

interface PaneStats {
  renders: number;
  ms: number | null;
}

function usePaneStats(variants: Variant[], name: string, streaming: boolean) {
  const [stats, setStats] = useState<Record<Variant, PaneStats>>({ rc: { renders: 0, ms: null }, signals: { renders: 0, ms: null } });
  const samples = useRef<Record<Variant, number[]>>({ rc: [], signals: [] });
  const base = useRef<Record<Variant, number>>({ rc: 0, signals: 0 });
  const tick = useRef(0);

  useEffect(() => {
    // Count from just after the panes have mounted, not their initial render.
    const reset = () => {
      samples.current = { rc: [], signals: [] };
      base.current = { rc: trackFor('rc').snapshot().total, signals: trackFor('signals').snapshot().total };
    };
    reset();
    const id = setTimeout(reset, 120);
    return () => clearTimeout(id);
  }, [name]);

  useEffect(() => {
    if (!streaming) return;
    let frame = 0;
    const loop = () => {
      for (const v of variants) {
        const dt = timedStep(v, name, tick.current);
        const list = samples.current[v];
        list.push(dt);
        if (list.length > 90) list.shift();
      }
      tick.current++;
      frame = requestAnimationFrame(loop);
    };
    frame = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(frame);
  }, [streaming, name, variants]);

  useEffect(() => {
    const id = setInterval(() => {
      const mean = (xs: number[]) => (xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : null);
      setStats({
        rc: { renders: trackFor('rc').snapshot().total - base.current.rc, ms: mean(samples.current.rc) },
        signals: { renders: trackFor('signals').snapshot().total - base.current.signals, ms: mean(samples.current.signals) },
      });
    }, 250);
    return () => clearInterval(id);
  }, []);

  const reset = () => {
    base.current = { rc: trackFor('rc').snapshot().total, signals: trackFor('signals').snapshot().total };
    samples.current = { rc: [], signals: [] };
  };
  return { stats, reset };
}

const fmtMs = (ms: number | null) => (ms == null ? '–' : ms < 1 ? `${(ms * 1000).toFixed(0)} µs` : `${ms.toFixed(2)} ms`);
const fmtInt = (n: number) => n.toLocaleString('en-US');

function Pane({ variant, name, stats, bodyClass }: { variant: Variant; name: string; stats: PaneStats; bodyClass?: string }) {
  const [pulse, setPulse] = useState(false);
  const last = useRef(stats.renders);
  useEffect(() => {
    if (stats.renders !== last.current) {
      last.current = stats.renders;
      setPulse(true);
      const id = setTimeout(() => setPulse(false), 220);
      return () => clearTimeout(id);
    }
  }, [stats.renders]);
  return (
    <div className={variant === 'signals' ? 'pane ours' : 'pane'}>
      <header>
        <h3>{variant === 'signals' ? 'React Compiler + signals' : 'React Compiler'}</h3>
      </header>
      <div className="stats">
        <div className={pulse ? 'stat pulse' : 'stat'}>
          <b>{fmtInt(stats.renders)}</b>
          <span>component renders</span>
        </div>
        <div className="stat">
          <b>{fmtMs(stats.ms)}</b>
          <span>JS per update</span>
        </div>
      </div>
      <div className={bodyClass ?? 'body'}>
        <Mount variant={variant} name={name} />
      </div>
    </div>
  );
}

const BOTH: Variant[] = ['rc', 'signals'];
const reducedMotion = typeof matchMedia !== 'undefined' && matchMedia('(prefers-reduced-motion: reduce)').matches;

function Hero() {
  const [streaming, setStreaming] = useState(!reducedMotion);
  const { stats, reset } = usePaneStats(BOTH, 'ticker', streaming);
  return (
    <section className="hero">
      <div className="wrap hero-grid">
        <div>
          <span className="status">Research prototype · not on npm</span>
          <h1>useState, compiled to DOM bindings</h1>
          <p className="lede">
            An experimental Babel plugin that runs before React Compiler. It turns component state into signals,
            writes text, attributes and styles straight to the DOM wherever a read is safe to bind, and hands every
            other read back to React. Components stay ordinary React.
          </p>
          <p className="muted">
            Both tables on the right run the same source. Each tick changes half the prices. On the left React
            re-renders every changed cell; on the right no component renders at all.
          </p>
          <div className="controls">
            <button className="btn primary" aria-pressed={streaming} onClick={() => setStreaming(!streaming)}>
              {streaming ? 'Pause the feed' : 'Start the feed'}
            </button>
            <button className="btn" onClick={reset}>Reset counters</button>
          </div>
          <p className="hero-links">
            <a href="#start">Get started</a> · <a href="#how">How it works</a> · <a href={REPO}>Source on GitHub</a>
          </p>
          <div className="facts">
            <span><b>{TESTS}</b>tests, compiled vs plain React</span>
            <span><b>0</b>DOM differences found</span>
            <span><b>10 KB</b>runtime, gzipped</span>
          </div>
        </div>
        <div className="versus">
          {BOTH.map((v) => (
            <Pane key={v} variant={v} name="ticker" stats={stats[v]} />
          ))}
        </div>
      </div>
    </section>
  );
}

// ---------------------------------------------------------------------------
// Benchmarks

type BenchVariant = { jsMs: number; renderMs: number; taskMs: number; renders: number };
type BenchSuite = {
  name: string;
  title: string;
  description: string;
  bound: boolean;
  iterations: number;
  sameDom: boolean;
  variants: Record<'react' | 'react-compiler' | 'signals+react-compiler', BenchVariant>;
  jsSpeedup: number;
  taskSpeedup: number;
};
type BenchRun = { date: string; browser: string; throttle: number; rounds: number; suites: BenchSuite[] } | null;

const RESULT_NOTES: Record<string, string> = {
  'list-select': 'Selecting one of 1,000 rows. Each row compares its id with the selection through a keyed selector, so only the two rows whose answer changes do any work.',
  dashboard: 'One 400-element component with a ticking clock, a progress bar and a badge. React Compiler re-runs it and bails out fast; the signal build never runs it.',
  drag: 'Pointer moves on one of 300 cards. The transform and the coordinate readout are written directly.',
  'list-update': 'A new array with 100 of 1,000 items changed. $For diffs it by key and hands each changed item to its row’s bindings; no component renders.',
  ticker: 'Half of 2,500 cells change per tick. JS drops, but table layout, the same in every build, takes most of the frame.',
  form: 'Typing into one of 200 fields whose values live in one object. Each field reads values[field] through a keyed projection, so a keystroke reaches one field; the summary binds.',
  'list-swap': 'Two rows trade places. Moving elements is React’s job in every build, so the cost is the same.',
  'list-plain-parent': 'The list component is left to React, so compiled rows receive plain values and re-render as usual, then their bindings re-check. This is the cost of a compiled child under an uncompiled parent.',
  'list-replace': 'All 1,000 rows are new. Every row pays for React’s elements and for its bindings and subscriptions: creation costs more than React Compiler alone.',
};

const RESULT_ORDER = ['list-select', 'dashboard', 'drag', 'list-update', 'ticker', 'form', 'list-swap', 'list-plain-parent', 'list-replace'];

const speedClass = (x: number) => (x >= 1.15 ? 'num win' : x < 0.9 ? 'num loss' : 'num');

function Results({ run }: { run: BenchRun }) {
  if (!run) return null;
  const suites = RESULT_ORDER.map((n) => run.suites.find((s) => s.name === n)).filter(Boolean) as BenchSuite[];
  return (
    <section className="band red" id="results">
      <div className="wrap">
        <h2>Large wins where an update touches little, a real cost where rows are created</h2>
        <p className="lede" style={{ marginTop: 14 }}>
          Main-thread JavaScript per update, compared with the same app built with React Compiler alone. Above 1× the
          signal build does less work; below 1× it does more. Production builds of React {'19.3'} and React Compiler 1.0 in
          Chromium {run.browser.split('.')[0]}, median of {run.rounds} runs.
        </p>
        <div className="results">
          {suites.map((s) => (
            <div className="result" key={s.name}>
              <div className={speedClass(s.jsSpeedup)}>{s.jsSpeedup.toFixed(1)}×</div>
              <div>
                <h3>{s.title}</h3>
                <p>{RESULT_NOTES[s.name]}</p>
                <p className="small">
                  {s.variants['react-compiler'].jsMs.toFixed(2)} ms → {s.variants['signals+react-compiler'].jsMs.toFixed(2)} ms of JS per update ·
                  {' '}{fmtInt(Math.round(s.variants['react-compiler'].renders))} → {fmtInt(Math.round(s.variants['signals+react-compiler'].renders))} component renders
                </p>
              </div>
            </div>
          ))}
        </div>
      </div>
    </section>
  );
}

function Bars({ rows, unit = 'ms' }: { rows: { label: string; value: number; kind?: 'ours' | 'floor' }[]; unit?: string }) {
  const max = Math.max(...rows.map((r) => r.value), 0.0001);
  return (
    <div className="bars">
      {rows.map((r) => (
        <div className={`bar-row ${r.kind ?? ''}`} key={r.label}>
          <span>{r.label}</span>
          <div className="track">
            <div className="fill" style={{ width: `${(r.value / max) * 100}%` }} />
          </div>
          <span className="val">
            {r.value.toFixed(2)} {unit}
          </span>
        </div>
      ))}
    </div>
  );
}

function Benchmarks() {
  const runs = { normal: bench.normal as BenchRun, throttled: bench.throttled as BenchRun };
  const [which, setWhich] = useState<'normal' | 'throttled'>('normal');
  const run = runs[which] ?? runs.normal;
  if (!run) return null;
  const floor = run.suites.find((s) => s.name === 'ticker-vanilla');
  return (
    <section className="band" id="benchmarks">
      <div className="wrap">
        <h2>Benchmarks</h2>
        <p className="lede" style={{ marginTop: 14 }}>
          Each suite is built three times from the same source and driven in headless Chromium. JavaScript time comes
          from a performance trace of the renderer's main thread; style, layout and paint are counted separately.
          The DOM of every build is compared after the last update.
        </p>
        {runs.throttled && (
          <div className="subtabs" role="tablist">
            <button role="tab" aria-selected={which === 'normal'} onClick={() => setWhich('normal')}>Full-speed CPU</button>
            <button role="tab" aria-selected={which === 'throttled'} onClick={() => setWhich('throttled')}>CPU slowed 4×</button>
          </div>
        )}
        {RESULT_ORDER.map((n) => run.suites.find((s) => s.name === n))
          .filter((s): s is BenchSuite => !!s)
          .map((s) => (
            <div className="suite" key={s.name}>
              <div className="suite-head">
                <div>
                  <h3>{s.title}</h3>
                  <p className="muted small" style={{ margin: '4px 0 0' }}>
                    {s.description} {s.iterations} updates per run.
                  </p>
                </div>
                <span className={s.jsSpeedup >= 1.15 ? 'x win' : s.jsSpeedup < 0.9 ? 'x loss' : 'x'}>
                  {s.jsSpeedup >= 1 ? `${s.jsSpeedup.toFixed(2)}× less JS` : `${(1 / s.jsSpeedup).toFixed(2)}× more JS`}
                </span>
              </div>
              <Bars
                rows={[
                  { label: 'React 19', value: s.variants.react.jsMs },
                  { label: 'React Compiler', value: s.variants['react-compiler'].jsMs },
                  { label: 'React Compiler + signals', value: s.variants['signals+react-compiler'].jsMs, kind: 'ours' },
                  ...(s.name === 'ticker' && floor ? [{ label: 'Hand-written DOM', value: floor.variants['react-compiler'].jsMs, kind: 'floor' as const }] : []),
                ]}
              />
              <p className="small muted" style={{ margin: '10px 0 0' }}>
                Whole main thread per update (JS, style, layout, paint): {s.variants['react-compiler'].taskMs.toFixed(2)} ms vs{' '}
                {s.variants['signals+react-compiler'].taskMs.toFixed(2)} ms ({s.taskSpeedup.toFixed(2)}×). Style, layout and paint:{' '}
                {s.variants['react-compiler'].renderMs.toFixed(2)} vs {s.variants['signals+react-compiler'].renderMs.toFixed(2)} ms.
                DOM after the run: {s.sameDom ? 'identical in all three builds' : 'DIFFERENT'}.
              </p>
            </div>
          ))}
        <h3 style={{ marginTop: 28 }}>Reading the numbers</h3>
        <p>
          React Compiler already makes re-renders cheap: re-running the 400-element dashboard costs about a fifth of a
          millisecond because cached JSX lets React skip unchanged subtrees. The signal compiler wins most where React
          still runs many components, or compares many props, for a change that touches little: selecting a row, editing
          a few items of a long list, a clock in a big component. In the ticker, React Compiler spends{' '}
          {floor ? (run.suites.find((s) => s.name === 'ticker')!.variants['react-compiler'].jsMs - floor.variants['react-compiler'].jsMs).toFixed(2) : '–'} ms
          per tick above hand-written DOM code; the signal build spends{' '}
          {floor ? (run.suites.find((s) => s.name === 'ticker')!.variants['signals+react-compiler'].jsMs - floor.variants['react-compiler'].jsMs).toFixed(2) : '–'} ms.
        </p>
        <p>
          It loses where work is created rather than updated. A new row costs React’s elements plus the row’s bindings
          and subscriptions, and a compiled row that re-renders anyway (because its parent was not compiled) also
          re-checks its bindings. Moving rows is React’s work in every build. Where layout dominates the frame, as in the
          ticker and every list suite, less JavaScript barely changes the total.
        </p>
        <p className="muted small">
          Measured {new Date(run.date).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' })} on an
          Apple Silicon laptop{run.throttle > 1 ? ` with the CPU slowed ${run.throttle}× through DevTools` : ''}. Run it yourself with{' '}
          <code>node --experimental-strip-types bench/run.ts</code>. Your numbers will differ; the ratios are what to compare.
        </p>
      </div>
    </section>
  );
}

// ---------------------------------------------------------------------------
// Playground

const PLAYGROUND: { name: string; title: string; intro: string }[] = [
  { name: 'list', title: 'Keyed list', intro: '200 rows from an array with map(). The signal build turns it into $For: selecting a row touches two class bindings, editing rows touches their text, and neither the list nor any row re-renders. Stream alternates the two. Replace and Reverse go through React in both panes.' },
  { name: 'form', title: 'Form', intro: 'Eight fields whose values live in one object. Type in any field: on the left the whole form re-renders; on the right only the field you type in does, because each field reads values[field] through a keyed projection. With eight fields React is already fast; the 200-field benchmark shows the difference growing with the form.' },
  { name: 'dashboard', title: 'Dashboard', intro: 'One large component with a clock, a progress bar, a status and an inbox count. Press Stream: on the left the whole dashboard re-runs every tick; on the right it never does.' },
  { name: 'drag', title: 'Drag', intro: 'Drag any card in either pane, or press Stream to move the first one. Each card owns its position; the signal build writes the transform and the readout directly.' },
  { name: 'cart', title: 'Derived values', intro: 'Subtotal, discount, shipping and total are plain consts computed from state. The compiler turns each into a computed, so changing the quantity never re-runs the component. The coupon checkbox does re-render it: React owns checked, so that state stays useState.' },
  { name: 'todo', title: 'Todos', intro: 'Toggle a task: only its item re-renders (it tracks todo.done for the checkbox). Adding a task goes through $For. Typing in the box re-renders the list component, because React owns the input’s value; the open count and autosave counter are bound.' },
  { name: 'counter', title: 'Counter', intro: 'The smallest case: text, a class and a style. Click in either pane, or Stream to click 60 times a second.' },
];

function Playground() {
  const [tab, setTab] = useState(PLAYGROUND[0]!.name);
  const [streaming, setStreaming] = useState(false);
  const [view, setView] = useState<'source' | 'signals' | 'signalsRc' | 'rc' | 'report'>('report');
  const [perf, setPerf] = useState<{ rc: number; signals: number } | null>(null);
  const [running, setRunning] = useState(false);
  const { stats, reset } = usePaneStats(BOTH, tab, streaming);
  const example = examples[tab];
  const meta = PLAYGROUND.find((p) => p.name === tab)!;

  const runPerf = async () => {
    setStreaming(false);
    setRunning(true);
    setPerf(null);
    await new Promise((r) => setTimeout(r, 50));
    const n = 150;
    const results: Record<Variant, number[]> = { rc: [], signals: [] };
    // Both panes get the same sequence of updates, so they end in the same state.
    const next: Record<Variant, number> = { rc: 1000, signals: 1000 };
    for (let round = 0; round < 3; round++) {
      for (const v of round % 2 ? (['signals', 'rc'] as Variant[]) : BOTH) {
        for (let w = 0; w < 10; w++) timedStep(v, tab, next[v]++);
        let total = 0;
        for (let k = 0; k < n; k++) total += timedStep(v, tab, next[v]++);
        results[v].push(total / n);
        await new Promise((r) => setTimeout(r, 0));
      }
    }
    const median = (xs: number[]) => xs.slice().sort((a, b) => a - b)[1]!;
    setPerf({ rc: median(results.rc), signals: median(results.signals) });
    setRunning(false);
  };

  return (
    <section className="band playground" id="playground">
      <div className="wrap">
        <h2>Playground</h2>
        <p className="lede" style={{ marginTop: 14 }}>
          Every example is compiled twice at build time from the source shown below and runs live in this page. Interact
          with either pane, stream updates, or run a timed test in your own browser.
        </p>
        <div className="tabs" role="tablist">
          {PLAYGROUND.map((p) => (
            <button
              key={p.name}
              role="tab"
              aria-selected={tab === p.name}
              onClick={() => {
                setTab(p.name);
                setStreaming(false);
                setPerf(null);
              }}
            >
              {p.title}
            </button>
          ))}
        </div>
        <p className="example-intro">{meta.intro}</p>
        <div className="controls">
          <button className="btn primary" aria-pressed={streaming} onClick={() => setStreaming(!streaming)}>
            {streaming ? 'Stop' : 'Stream updates'}
          </button>
          <button className="btn" onClick={runPerf} disabled={running}>
            {running ? 'Running…' : 'Run timed test'}
          </button>
          <button className="btn" onClick={reset}>Reset counters</button>
        </div>
        <div className="versus">
          {BOTH.map((v) => (
            <Pane key={tab + v} variant={v} name={tab} stats={stats[v]} />
          ))}
        </div>
        {perf && (
          <div className="perf">
            <h3 style={{ marginBottom: 10 }}>
              {perf.rc / perf.signals >= 1 ? `${(perf.rc / perf.signals).toFixed(2)}× less JS per update` : `${(perf.signals / perf.rc).toFixed(2)}× more JS per update`} in your browser
            </h3>
            <Bars
              unit="ms"
              rows={[
                { label: 'React Compiler', value: perf.rc },
                { label: 'React Compiler + signals', value: perf.signals, kind: 'ours' },
              ]}
            />
            <p className="small muted" style={{ margin: '10px 0 0' }}>
              Median of three runs of 150 updates, each forced to finish synchronously with flushSync, so the time is
              script and DOM writes without layout or paint.
            </p>
          </div>
        )}
        <div className="subtabs" role="tablist">
          {(
            [
              ['report', 'What the compiler decided'],
              ['source', 'Source'],
              ['signals', 'React Signal Compiler output'],
              ['signalsRc', 'Then React Compiler'],
              ['rc', 'React Compiler alone'],
            ] as const
          ).map(([k, label]) => (
            <button key={k} role="tab" aria-selected={view === k} onClick={() => setView(k)}>
              {label}
            </button>
          ))}
        </div>
        {view === 'report' ? (
          <ReportTable report={example.report} />
        ) : (
          <Code
            label={{ source: `${tab}.tsx`, signals: 'after @react-signal-compiler/compiler', signalsRc: 'after @react-signal-compiler/compiler, then babel-plugin-react-compiler', rc: 'after babel-plugin-react-compiler' }[view]}
            code={example[view]}
          />
        )}
        <Editor />
      </div>
    </section>
  );
}

// ---------------------------------------------------------------------------
// Static sections

const PIPES = [
  { name: 'React', steps: ['state changes', 'component runs', 'new elements', 'reconcile', 'commit'], skip: [] as number[], hot: [] as number[] },
  { name: 'React Compiler', steps: ['state changes', 'component runs', 'cached elements', 'reconcile changed parts', 'commit'], skip: [], hot: [] },
  { name: 'React Signal Compiler', steps: ['state changes', 'component runs', 'reconcile', 'binding writes the DOM'], skip: [1, 2], hot: [3] },
];

const READS: [string, string, string][] = [
  ['Only child of a host element', '<td>{price.toFixed(2)}</td>', 'Text written directly (textContent, as React does)'],
  ['Text among other text', '<p>{x}, {y}</p>', "React's own text nodes updated in place"],
  ['Host attribute', 'className={on ? "on" : ""}', 'Attribute written with React DOM’s rules'],
  ['Style property', 'style={{ width: w }}', 'One property, React’s unit rules'],
  ['Event handler', 'onClick={() => setN(n + 1)}', 'Reads the committed value, like a React snapshot'],
  ['Derived const, useMemo', 'const total = qty * price', 'Becomes a computed'],
  ['Prop to a compiled component', '<Meter value={load} />', 'The signal is passed; the child binds it, the parent never renders'],
  ['Prop to any other component', '<DatePicker value={day} />', 'The value is passed; the parent re-renders when it changes'],
  ['Keyed map in JSX', '{items.map(i => <Row key={i.id} … />)}', '$For: each row gets its item as a signal'],
  ['Row comparing with shared state', 'selected={item.id === sel}', 'Keyed selector: only the rows whose answer changes run'],
  ['Row reading shared state by key', 'value={values[field]}', 'Keyed projection: only the rows whose entry changed run'],
  ['A pure expression React needs', '{n > 5 ? <A/> : <B/>}, value={values[id]}', 'Tracked narrowly: re-renders only when the expression changes'],
  ['A bare value choosing elements', '{open ? <A/> : <B/>}', 'React re-renders (deopt)'],
  ['Effect dependency, hook argument, key, spread', 'useEffect(…, [n])', 'React re-renders (deopt)'],
];

const GOTCHAS: { title: string; body: string; fix?: string }[] = [
  {
    title: 'Async callbacks read the latest value',
    body: 'A timer started in a handler, like setTimeout(() => alert(count), 3000), shows count when it fires. React shows the value from the render that created the handler.',
    fix: 'Spec D1. Mark the state with /* @rsc-track */ to keep React’s behaviour.',
  },
  {
    title: 'Callbacks passed to components keep their identity',
    body: 'An onSomething callback that reads bound state does not change when the state does, because the parent no longer re-renders. A child effect that depends on it will not re-run.',
    fix: 'Spec D2. callbackIdentity: "strict" makes those signals re-render instead.',
  },
  {
    title: 'Components render less',
    body: 'That is the point, but code that counts renders or does work during render sees fewer renders. Rows made from a map callback are memoized, so a row whose props did not change is skipped where React would run the callback again.',
    fix: 'Spec D3. Rendering should be pure anyway.',
  },
  {
    title: 'A compiled child under an uncompiled parent costs more',
    body: 'When a parent passes plain values (it is not compiled, or the value cannot stay a signal), a compiled child re-renders as before and then re-checks its bindings. In the benchmark that is about 1.5× React Compiler’s JavaScript for those re-renders.',
    fix: 'Compile whole subtrees, or mark the child with \'use no signals\'.',
  },
  {
    title: 'Tracked values re-render synchronously',
    body: 'A value React still needs (an input’s value, a condition, a prop for a third-party component) reaches it through useSyncExternalStore, which React always renders synchronously. Inside startTransition those updates are not time-sliced.',
    fix: 'Use /* @rsc-track */ on state you update in transitions.',
  },
  {
    title: 'react-dom’s flushSync does not flush bindings',
    body: 'flushSync(() => setOpen(true)) commits React state synchronously, but a bound value is written by the next signal flush, not inside flushSync. Code that measures layout right after needs the value tracked.',
    fix: 'Use /* @rsc-track */, or call flushSync from @react-signal-compiler/react as well.',
  },
  {
    title: 'Row components appear in DevTools',
    body: 'A map callback that returns host elements becomes a component named after its parent (App$Row0). One that returns a single component is rendered directly with a props factory and adds nothing.',
  },
  {
    title: 'Flush timing leans on React internals',
    body: 'Outside events, flushes go through React’s scheduler package. During clicks and keypresses they run as a sync update of a tiny component in a hidden root, so React renders what they cause before it restores controlled inputs. Neither is documented as public behaviour.',
  },
  {
    title: 'A discarded concurrent render can leak into bindings',
    body: 'Bindings keep the closures of the latest render. If React throws that render away, bindings can use its props until the next commit corrects them.',
  },
  {
    title: 'Duplicate keys inside a bound hole',
    body: 'Rendering the same keyed element twice through a bound text hole shows it twice. React dedupes duplicate keys, and logs an error, because it is a bug.',
  },
];

/** What the approach cannot do: by design, without React's help, or not yet. */
const LIMITS: { kind: 'design' | 'react' | 'later'; title: string; body: string }[] = [
  { kind: 'design', title: 'Skip React for structure', body: 'Adding, removing or moving elements always goes through React’s reconciliation. $For spares the parent’s render, but React still moves the rows: swapping two rows costs the same in every build. Avoiding that means replacing React’s renderer, which is a different framework.' },
  { kind: 'design', title: 'Create UI more cheaply than React Compiler', body: 'A new bound element pays for React’s element and fiber and also for its bindings and subscriptions. Mounting 1,000 rows costs more JavaScript than React Compiler alone, and analysis can only shrink that overhead, not remove it.' },
  { kind: 'design', title: 'Time-slice bound updates', body: 'A binding writes the DOM in one step. startTransition cannot render it in the background, useDeferredValue cannot hold it back and Suspense cannot keep showing the old value. Routing such updates through React (spec §11.1) would make them correct and remove their benefit.' },
  { kind: 'design', title: 'Bind form values', body: 'value, checked and selected stay React’s: it tracks them to detect changes and restores them after each event. Writing them directly would break onChange and move the caret. They can only be tracked narrowly, which re-renders the field that owns them.' },
  { kind: 'design', title: 'Give delayed callbacks the old value', body: 'A timer started in a handler reads the value when it fires (D1). In React a re-render would have made a new closure holding the old value; without the re-render there is no such closure, and the compiler cannot tell which callbacks will run later.' },
  { kind: 'design', title: 'Speed up code it cannot see', body: 'An uncompiled component (a library, a skipped file) receives plain values, and its parent re-renders for it as before. Components that spread or pass on their whole props object never accept signals, because the compiler cannot know which props they read.' },
  { kind: 'design', title: 'Reach React Native or Server Components', body: 'Bindings write DOM nodes. React Native’s Fabric has no public way to set a view’s prop without a commit, and Server Components have no state to bind. Server rendering itself works and produces the same HTML.' },
  { kind: 'react', title: 'Flush with react-dom’s flushSync', body: 'Signals flush on their own schedule. Making flushSync(() => set(x)) write bound values synchronously needs a hook into React’s flush that does not exist.' },
  { kind: 'react', title: 'Show binding work in the Profiler', body: 'Binding writes are not React renders. React DevTools shows fewer renders but not the work that replaced them.' },
  { kind: 'later', title: 'Context', body: 'Spec §9.2: a provider whose value holds signals, read narrowly by compiled consumers. Today a provider value is tracked as a whole and React propagates it as usual.' },
  { kind: 'later', title: 'Effect dependencies and reducers', body: 'useEffect(…, [count]) keeps count in React; re-running the effect from the signal instead (spec §8.6), useReducer and cross-module custom hooks are not built.' },
  { kind: 'later', title: 'More list shapes', body: 'Maps whose callback returns conditionally, destructures its item, sits inside && or is stored in a variable first fall back to React; so do lists rendered as children of a component.' },
  { kind: 'later', title: 'Tooling', body: 'Shadow verification (spec §13.1), a deopt overlay and the ESLint rules. The compiler’s report is attached to Babel’s metadata and printed with report: "summary".' },
];

const MILESTONES: { id: string; what: string; state: string; done?: boolean }[] = [
  { id: 'M0', what: 'Signal runtime: committed and pending values, React snapshot semantics, batching, glitch-free computeds, ordered effects, keyed selectors', state: 'Done', done: true },
  { id: 'M1', what: 'Single-component compiler: text, attributes, styles and handler snapshots bound; everything else deopts. React Compiler interop checked', state: 'Done', done: true },
  { id: 'M2', what: 'Derived values and useMemo (done), narrow tracking of render-path reads (done); effect dependencies, useReducer, custom hooks', state: 'Partly done' },
  { id: 'M3', what: 'Signals passed as props to compiled children, checked per prop at runtime across modules (done); context', state: 'Props done', done: true },
  { id: 'M4', what: 'Keyed lists: map callbacks become rows of $For, item changes reach only their row, structure goes through React', state: 'Done', done: true },
  { id: 'M5', what: 'Shadow verification, deopt overlay, ESLint rules, transition routing', state: 'Not started' },
];

function App() {
  const counter = snippets.counter;
  const search = snippets.search;
  const props = snippets.props;
  const list = snippets.list;
  const normal = bench.normal as BenchRun;
  const speed = (name: string) => normal?.suites.find((s) => s.name === name)?.jsSpeedup ?? NaN;
  return (
    <>
      <nav className="top">
        <div className="wrap">
          <strong>React Signal Compiler</strong>
          {typeof location !== 'undefined' && location.pathname.includes('/playground/') && <a href="../">← Home</a>}
          <a href="#why">Why</a>
          <a href="#start">Get started</a>
          <a href="#how">How it works</a>
          <a href="#playground">Playground</a>
          <a href="#benchmarks">Benchmarks</a>
          <a href="#api">API</a>
          <a href="#gotchas">Gotchas</a>
          <a href="#limits">Limits</a>
          <a href="#faq">FAQ</a>
          <a href={REPO} className="gh">GitHub</a>
        </div>
      </nav>
      <Hero />
      <Results run={bench.normal as BenchRun} />

      <section className="band" id="why">
        <div className="wrap">
          <h2>Why: the component still runs</h2>
          <p className="lede" style={{ marginTop: 14 }}>
            React re-renders a component when its state changes. React Compiler makes that re-render cheaper by caching
            elements, but the component function still runs and React still reconciles what it returns. For a value that
            only ever lands in a class name or a text node, none of that work is needed.
          </p>
          <div className="pipes">
            {PIPES.map((p) => (
              <div className="pipe" key={p.name}>
                <h3>{p.name}</h3>
                <div className="steps">
                  {p.steps.map((s, i) => (
                    <span key={s} style={{ display: 'contents' }}>
                      {i > 0 && <span className="arrow">→</span>}
                      <span className={p.skip.includes(i) ? 'step skip' : p.hot.includes(i) ? 'step hot' : 'step'}>{s}</span>
                    </span>
                  ))}
                </div>
              </div>
            ))}
          </div>
          <p style={{ marginTop: 24 }}>
            Projects like Preact Signals and Legend-State get fine-grained updates by asking you to write signals. This
            compiler takes unmodified <code>useState</code> code, decides read by read what is safe to bind, keeps
            React’s snapshot semantics in handlers, and silently falls back to React for everything else. The two
            compilers stack: this one runs first, React Compiler memoizes whatever still re-renders.
          </p>
        </div>
      </section>

      <GetStarted reportText={(snippets as any).list.reportText} />

      <section className="band" id="how">
        <div className="wrap">
          <h2>How it works</h2>
          <p className="lede" style={{ marginTop: 14 }}>
            Two pieces: a Babel plugin that decides, read by read, where each value can go, and a small runtime that
            moves the values there while keeping React’s semantics.
          </p>
          <Architecture />
          <h3 style={{ marginTop: 32 }}>1. It classifies every read of every piece of state</h3>
          <div className="scroll" style={{ marginTop: 12 }}>
            <table className="data">
              <thead>
                <tr>
                  <th>Where the value is read</th>
                  <th>Example</th>
                  <th>What happens</th>
                </tr>
              </thead>
              <tbody>
                {READS.map(([where, ex, what]) => (
                  <tr key={where}>
                    <td>{where}</td>
                    <td><code>{ex}</code></td>
                    <td className={what.startsWith('React re-renders') ? 'muted' : ''}>{what}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <h3 style={{ marginTop: 32 }}>2. If every read binds, the state becomes a signal</h3>
          <p style={{ marginTop: 8 }}>
            The source on the left is the compiler’s input; the right is its real output, generated when this page was
            built. The vdom keeps the committed value, so React never disagrees with what a binding wrote.
          </p>
          <div className="split">
            <Code label="Counter.jsx" code={counter.source} />
            <Code label="after @react-signal-compiler/compiler" code={counter.compiled} />
          </div>
          <h3>3. Values React still needs are tracked narrowly, everything else falls back</h3>
          <p style={{ marginTop: 8 }}>
            Here <code>query</code> reaches an input’s value, which React owns, so it stays <code>useState</code> and typing
            re-renders as before. The filtered results become a computed passed to <code>List</code> as a signal, the early
            return reads a computed of <code>!results.length</code> (re-rendering only when that flips), and{' '}
            <code>focused</code> only reaches a class name, so focus and blur never re-render.
          </p>
          <div className="split">
            <Code label="Search.jsx" code={search.source} />
            <Code label="after @react-signal-compiler/compiler" code={search.compiled} />
          </div>
          <ReportTable report={search.report} />
          <h3 style={{ marginTop: 32 }}>4. Signals cross into compiled children</h3>
          <p style={{ marginTop: 8 }}>
            A compiled component lists the props it can take as signals: the ones it only binds, passes on, or tracks
            narrowly. The parent passes the signal itself, so it never re-renders for that value and a memoized child sees
            props that never change. For a child in another module the check happens at runtime, prop by prop; a child
            that does not accept a signal gets the value, and the parent re-renders for it as before.
          </p>
          <div className="split">
            <Code label="Panel.jsx" code={props.source} />
            <Code label="after @react-signal-compiler/compiler" code={props.compiled} />
          </div>
          <h3 style={{ marginTop: 32 }}>5. A keyed map becomes $For</h3>
          <p style={{ marginTop: 8 }}>
            The callback becomes a row (here a props factory, because it returns a single compiled component) and the
            array a signal. $For diffs a new array by key: a kept row whose item changed gets it through its own signal, so
            only that row’s bindings run; added, removed or moved rows go to React. A row comparing its id with shared
            state goes through a keyed selector, so a new selection reaches two rows, not all of them.
          </p>
          <ForDiagram />
          <div className="split">
            <Code label="Table.jsx" code={list.source} />
            <Code label="after @react-signal-compiler/compiler" code={list.compiled} />
          </div>
          <h3 style={{ marginTop: 32 }}>6. A small runtime keeps React’s semantics</h3>
          <UpdateFlow />
          <div className="gotchas" style={{ marginTop: 8 }}>
            <div className="gotcha">
              <h3>Snapshot reads</h3>
              <p>A set only queues. Reads return the committed value until the flush, so <code>setCount(count + 1)</code> twice adds one and two updater calls add two, exactly as in React.</p>
            </div>
            <div className="gotcha">
              <h3>Same frame as React</h3>
              <p>Flushes run when React would commit the same update: with React’s own sync work during a click or keypress (before it restores controlled inputs), and with React’s scheduler otherwise, so bound and React-rendered DOM paint together.</p>
            </div>
            <div className="gotcha">
              <h3>React DOM’s rules</h3>
              <p>Attributes and styles are written with a copy of React DOM 19’s own logic, checked by over 11,000 parity cases against React itself, including booleans, URLs and units.</p>
            </div>
            <div className="gotcha">
              <h3>Renders see the whole event</h3>
              <p>The first compiled hook to run in a render commits pending signal updates, so a render caused by the same click as a signal update sees it, as with React state. A bound expression that throws re-renders its component instead, so the error reaches an error boundary, or vanishes if React removes the element in the same update.</p>
            </div>
            <div className="gotcha">
              <h3>Hand-off to React</h3>
              <p>When a bound text value becomes an element, or a text node has to appear or disappear, the binding clears its claim and re-renders the component through an epoch that even cached elements depend on.</p>
            </div>
          </div>
        </div>
      </section>

      <Playground />
      <Benchmarks />
      <Api />

      <section className="band" id="gotchas">
        <div className="wrap">
          <h2>Gotchas</h2>
          <p className="lede" style={{ marginTop: 14 }}>
            The goal is that nothing a reasonable test suite checks behaves differently. These are the known exceptions,
            and the places where this prototype leans on React behaviour that is not documented as public.
          </p>
          <div className="gotchas">
            {GOTCHAS.map((g) => (
              <div className="gotcha" key={g.title}>
                <h3>{g.title}</h3>
                <p>{g.body}</p>
                {g.fix && <p className="muted small">{g.fix}</p>}
              </div>
            ))}
          </div>
        </div>
      </section>

      <section className="band" id="limits">
        <div className="wrap">
          <h2>What it can’t do</h2>
          <p className="lede" style={{ marginTop: 14 }}>
            Some limits come with the approach itself: the compiler keeps React in charge of the tree, so anything that
            changes the tree, anything React schedules, and anything React owns stays React’s. Others need help from
            React. The rest are simply not built yet.
          </p>
          {(
            [
              ['design', 'Not possible by design'],
              ['react', 'Not possible without React’s help'],
              ['later', 'Possible, not built yet'],
            ] as const
          ).map(([kind, heading]) => (
            <div key={kind} className={`limits ${kind}`}>
              <h3>{heading}</h3>
              <div className="gotchas">
                {LIMITS.filter((l) => l.kind === kind).map((l) => (
                  <div className="gotcha" key={l.title}>
                    <h3>{l.title}</h3>
                    <p>{l.body}</p>
                  </div>
                ))}
              </div>
            </div>
          ))}
        </div>
      </section>

      <Faq />

      <section className="band red" id="status">
        <div className="wrap">
          <h2>Status: it works, and it pays off where updates are small</h2>
          <p className="lede" style={{ marginTop: 14 }}>
            Every fixture behaves exactly like plain React: {TESTS} tests compare the compiled and uncompiled builds after
            every interaction, with and without StrictMode, through server rendering and hydration, and check that React
            Compiler optimizes the output as well as the original. Against React Compiler the signal build does{' '}
            {speed('list-select').toFixed(1)}× less JavaScript selecting a row, {speed('dashboard').toFixed(1)}× on the
            dashboard and {speed('list-update').toFixed(1)}× updating list items, about the same moving rows, and{' '}
            {(1 / speed('list-replace')).toFixed(1)}× more creating them.
          </p>
          <div className="steps-list" style={{ marginTop: 16 }}>
            {MILESTONES.map((m) => (
              <div className="ms" key={m.id}>
                <span className="id">{m.id}</span>
                <span>{m.what}</span>
                <span className={m.done ? 'state done' : 'state'}>{m.state}</span>
              </div>
            ))}
          </div>
          <h3 style={{ marginTop: 28 }}>What would decide it</h3>
          <p>
            The spec asked for three times less scripting than React Compiler on update-heavy screens. That holds for
            selection and for large components with small dynamic parts, not for every suite, and creation costs more. A
            real application, compiled whole, would show which side its screens fall on: one that mostly updates what is
            already there gains; one that mostly mounts and unmounts does not.
          </p>
        </div>
      </section>

      <footer className="site">
        <div className="wrap foot">
          <div>
            <strong>React Signal Compiler</strong>
            <p>
              A research prototype built from the project spec with React 19.3, React Compiler 1.0 and Babel 8. This page is
              compiled with React Signal Compiler too. Package names (<code>@react-signal-compiler/*</code>) are placeholders.
            </p>
          </div>
          <ul>
            <li><a href={REPO}>Source on GitHub</a></li>
            <li><a href={`${REPO}/blob/main/SPEC.md`}>Technical spec</a></li>
            <li><a href={`${REPO}/blob/main/RESEARCH.md`}>Prior art</a></li>
            <li><a href={`${REPO}/tree/main/bench`}>Benchmark code and results</a></li>
            <li><a href={`${REPO}/tree/main/tests/fixtures`}>Test fixtures</a></li>
          </ul>
        </div>
      </footer>
    </>
  );
}

createRoot(document.getElementById('root')!).render(<App />);

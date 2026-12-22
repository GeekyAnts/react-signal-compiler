import type { ReactNode } from 'react';
import Link from 'next/link';
import { CodeBlock } from '@/components/CodeBlock';
import { DemoPanes } from '@/components/DemoPanes';
import { UpdateDiagram } from '@/components/UpdateDiagram';
import { BenchChart, type BenchRow } from '@/components/BenchChart';
import { Bolt, Hourglass } from '@/components/Icons';
import { fmtX } from '@/lib/verdict';
import { highlight } from '@/components/highlight';
import { bench, examples } from '@/lib/data';
import { EXAMPLES } from '@/lib/examples';
import { AUTHOR, AUTHOR_URL, BASE_PATH, DESCRIPTION, NAME, ORG, ORG_URL, REPO, SITE_URL } from '@/lib/site';

function Head({ title, children }: { title: ReactNode; children?: ReactNode }) {
  return (
    <div className="section-head">
      <h2>{title}</h2>
      {children && <p>{children}</p>}
    </div>
  );
}

/** Benchmark suites in the order shown: suite, what it does, and its scale. */
const BENCH: [string, string, string][] = [
  ['list-select', 'Select a row', 'in a list of 1,000'],
  ['drag', 'Drag a card', 'among 300 cards'],
  ['dashboard', 'Tick a dashboard', 'a clock in one large component'],
  ['form', 'Type into a form', 'of 200 fields'],
  ['list-update', 'Edit 100 rows', 'in a list of 1,000'],
  ['ticker', 'Stream live prices', 'into a 2,500-cell table'],
  ['list-swap', 'Swap two rows', 'in a list of 1,000'],
  ['balls', 'Move 1,000 balls', 'every ball, every frame'],
  ['balls-state', 'Move 1,000 balls', 'positions in an array in state'],
  ['list-plain-parent', 'Edit 100 rows', 'when the list is not compiled'],
  ['list-replace', 'Replace every row', '1,000 new rows'],
];

const BENCH_ROWS: BenchRow[] = BENCH.flatMap(([key, title, detail]) => {
  const s = bench.suites.find((x) => x.name === key);
  if (!s) return [];
  const v = s.variants;
  return [{ key, title, detail, react: v.react.jsMs, rc: v['react-compiler'].jsMs, ours: v['signals+react-compiler'].jsMs }];
});

/** The biggest win against React Compiler: the hero's figure, the same as the benchmark card's title. */
const BEST = BENCH_ROWS.reduce((a, b) => (b.rc / b.ours > a.rc / a.ours ? b : a));

/** How the hero names each suite, should it be the biggest win. */
const HERO_CASE: Record<string, string> = {
  'list-select': 'selecting one of 1,000 rows',
  drag: 'dragging one of 300 cards',
  dashboard: 'ticking a large dashboard',
  form: 'typing into a 200-field form',
  'list-update': 'editing 100 of 1,000 rows',
  ticker: 'streaming 2,500 prices',
};

/** Playground examples linked from the landing page. */
const MORE_DEMOS: [string, string, string][] = [
  ['scoreboard', 'Scoreboard', '300 memoized rows, scored and selected without a render'],
  ['sierpinski', 'Sierpinski triangle', '1,822 components, a new transform every frame'],
  ['balls', 'Balls', 'Every ball moves every frame: where it stops helping'],
];

const VITE = `// vite.config.ts
import { defineConfig } from 'vite';
import signals from '@react-signal-compiler/vite';

// Instead of @vitejs/plugin-react: it compiles
// JSX and TypeScript, then runs React Compiler.
export default defineConfig({
  plugins: [signals()],
});`;

const INSTALL = `npm install @react-signal-compiler/react
npm install -D @react-signal-compiler/vite`;

const ROADMAP: [string, string, [string, string][]][] = [
  ['Built', 'done', [
    ['useState to DOM bindings', 'Text, attributes and styles written directly; handlers read a snapshot.'],
    ['Derived values', 'Consts computed from state, and useMemo, become computed signals.'],
    ['Signal props', 'Compiled children receive signals, checked per prop at run time, across modules.'],
    ['Keyed lists', 'A keyed map() becomes a list whose rows get their item as a signal.'],
  ]],
  ['Next', 'next', [
    ['Context', 'Theme and selection reach compiled leaves without re-rendering providers.'],
    ['State-management libraries', 'Values selected from Redux, Zustand, Jotai and other stores feed bindings, so a store update writes the DOM without a render.'],
    ['useReducer and effects', 'Reducer state as signals, effect dependencies, custom hooks across modules.'],
  ]],
  ['Later', 'later', [
    ['Cheaper creation', 'One effect per component instead of one per binding, lazier subscriptions.'],
    ['Transitions', 'Route bound updates through startTransition when it is used.'],
    ['Tooling', 'ESLint rules, shadow verification, and a real application compiled whole.'],
  ]],
];

const LIMITS: [string, ReactNode][] = [
  ['Structure is still React’s', 'Adding, removing and moving elements goes through reconciliation, and value, checked and selected stay with React.'],
  ['Creating UI costs more', 'A new row pays for React’s elements and for its own bindings.'],
  [
    'Nothing to skip, nothing gained',
    <>
      When every element changes on every frame, as in the{' '}
      <Link href="/playground/balls/" className="link">balls test</Link>, it reaches about the same frame rate as React Compiler:
      restyling and painting every element costs the same. With positions in an array in state it uses more JavaScript.
    </>,
  ],
  ['No time slicing for bindings', 'startTransition and Suspense cannot hold back a value written directly.'],
  ['Timers read the latest value', 'A callback that fires later sees the current state, not the state of the render that created it.'],
  ['Only useState is taken over', 'Redux, Zustand, Jotai, useReducer and context re-render as they do today. useState next to them is still compiled.'],
  ['Code it cannot see', 'Uncompiled components get plain values, and a component that spreads its props never accepts signals.'],
  ['Invisible to React’s tools', 'The Profiler does not show binding work, and react-dom’s flushSync does not flush bindings.'],
  ['Web only', 'Bindings write DOM nodes. React Native and Server Components are out of scope.'],
];

export default function Home() {
  const thermostat = examples.thermostat!;
  // Structured data for search engines: what this is, where the code is, who made it.
  const jsonLd = {
    '@context': 'https://schema.org',
    '@type': 'SoftwareSourceCode',
    name: NAME,
    description: DESCRIPTION,
    url: `${SITE_URL}/`,
    codeRepository: REPO,
    programmingLanguage: ['TypeScript', 'JavaScript'],
    runtimePlatform: 'React 19',
    author: { '@type': 'Person', name: AUTHOR, url: AUTHOR_URL },
    publisher: { '@type': 'Organization', name: ORG, url: ORG_URL },
  };
  return (
    <main>
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLd) }} />
      <section className="hero">
        <div className="wrap">
          <h1>{NAME}</h1>
          <p className="subtitle">Fine-grained updates for the React you already write</p>
          <a className="hero-stat" href="#benchmarks">
            <Bolt size={14} />
            {fmtX(BEST.rc / BEST.ours)} less JavaScript execution time {HERO_CASE[BEST.key] ?? 'in the best case'}, vs React Compiler
            <span aria-hidden="true">→</span>
          </a>
          <p className="lede">
            A compiler that turns <code>useState</code> into direct DOM updates wherever that is safe, and leaves the rest to
            React. No new APIs. It runs before React Compiler.
          </p>
          <div className="actions">
            <a className="btn primary" href="#start">Get started</a>
            <Link className="btn" href="/playground/">Open the playground</Link>
          </div>
          <p className="fineprint">
            An independent research project: not production-ready, React DOM only. Not affiliated with, or endorsed by, the React
            team or Meta.
          </p>
          <DemoPanes
              frame="window"
              name="thermostat"
              step="sweep"
              steps={120}
              interval={40}
              playLabel="Simulate updates"
              title={<><b>Thermostat.tsx</b> &nbsp;Drag a slider in either build, and watch what renders.</>}
              sourceHtml={highlight(thermostat.source)}
            />
        </div>
      </section>

      <section className="section" id="benchmarks">
        <div className="wrap">
          <Head title="Measured against React and React Compiler">
            The same apps, built three ways with React 19.3: plain React, React Compiler 1.0, and React Compiler with {NAME} in
            front. JavaScript execution time per update, median of {bench.rounds} runs in Chromium. Faster where an update touches little of the
            page; slower where the page is being built.
          </Head>
          <BenchChart
            rows={BENCH_ROWS}
            subtitle={`Per update, against React Compiler alone · React 19.3 · median of ${bench.rounds} runs in Chromium`}
          />
          <div className="fit">
            <div>
              <h3 className="good"><Bolt size={16} />Good fit</h3>
              <ul>
                <li>Selecting in long lists and tables</li>
                <li>Large forms, edited one field at a time</li>
                <li>Dashboards and tickers where a few values change</li>
                <li>Dragging, and other styles that follow the pointer</li>
              </ul>
            </div>
            <div>
              <h3 className="poor"><Hourglass size={16} />Poor fit</h3>
              <ul>
                <li>Screens that mostly build new UI</li>
                <li>Everything animating on every frame</li>
                <li>Lists re-rendered by a parent that is not compiled</li>
              </ul>
            </div>
          </div>
          <p className="bench-note">
            Plain React is the same source with no compiler; the list’s rows use memo, as a tuned app would. React Compiler alone
            helps most on the large component. New rows pay for React’s elements and for their own bindings, so creating UI costs
            more. Layout and paint are the same in every build and often take most of a frame. The two balls rows were measured a
            day later than the rest, after a compiler change that affects only them.{' '}
            <a href={`${REPO}/tree/main/bench`}>Benchmark code and full results</a> ·{' '}
            <a href={`${BASE_PATH}/benchmark.png`} download>Download this chart as an image</a>
          </p>
        </div>
      </section>

      <section className="section" id="compare">
        <div className="wrap">
          <Head title="One update, three ways">
            React re-runs the component that owns the state and every child it renders. React Compiler memoizes, so children whose
            props did not change are skipped. {NAME} goes one step further: the value becomes a signal, and the one DOM node that
            shows it is written directly.
          </Head>
          <UpdateDiagram />
          <div className="columns after-diagram">
            <div>
              <span className="tag">bound</span>
              <h3>Written to the DOM</h3>
              <p>Text, attributes and style properties update in place. The component does not run.</p>
              <ul>
                <li><code>{'{temp}°C'}</code></li>
                <li><code>{"className={hot ? 'hot' : ''}"}</code></li>
                <li><code>{'style={{ width }}'}</code></li>
              </ul>
            </div>
            <div>
              <span className="tag">passed along</span>
              <h3>Handed over as signals</h3>
              <p>Props reach compiled children without re-rendering the parent; list rows get their item as a signal.</p>
              <ul>
                <li><code>{'<Meter value={load} />'}</code></li>
                <li><code>{'items.map((item) => <Row … />)'}</code></li>
                <li><code>{'{count > 5 && <Badge />}'}</code></li>
              </ul>
            </div>
            <div>
              <span className="tag">left to React</span>
              <h3>Exactly as before</h3>
              <p>Effect dependencies, form values and elements chosen by a value stay useState and re-render as usual.</p>
              <ul>
                <li><code>{'useEffect(…, [count])'}</code></li>
                <li><code>{'<input value={query} />'}</code></li>
                <li><code>{'{open ? <A /> : <B />}'}</code></li>
              </ul>
            </div>
          </div>
        </div>
      </section>

      <section className="section" id="how">
        <div className="wrap">
          <Head title="Your component, compiled">
            The compiler keeps your component and changes where its state goes. A value that only reaches text, attributes or
            styles becomes a signal, and the elements it reaches get bindings. The virtual DOM still receives the current value,
            so React and the page never disagree.
          </Head>
          <div className="split">
            <CodeBlock title="What you write" code={thermostat.source} />
            <CodeBlock title={`What ${NAME} emits`} code={thermostat.signals} tall />
          </div>
          <div className="columns notes">
            <div>
              <span className="tag">useSignalState</span>
              <h3>Signals, not re-renders</h3>
              <p>State becomes a signal and <code>hot</code> a computed value; <code>level</code>, used once, goes straight into its binding. Changing state no longer runs the component.</p>
            </div>
            <div>
              <span className="tag">useBind</span>
              <h3>Bindings for what changes</h3>
              <p>The reading, the class and the width are written directly, with React DOM’s own rules for each.</p>
            </div>
            <div>
              <span className="tag">peek()</span>
              <h3>Handlers see a snapshot</h3>
              <p>Reads in handlers return the committed value, so <code>setTemp(temp + 1)</code> behaves exactly as in React.</p>
            </div>
          </div>
          <div className="more-demos">
            <h3>Bigger examples, in the playground</h3>
            <div className="cards">
              {MORE_DEMOS.map(([slug, title, summary]) => (
                <Link key={slug} href={`/playground/${slug}/`} className="card">
                  <b>{title}</b>
                  <span>{summary}</span>
                </Link>
              ))}
              <Link href="/playground/" className="card">
                <b>All {EXAMPLES.length} examples →</b>
                <span>Side by side, with re-render highlights and a timed test</span>
              </Link>
            </div>
          </div>
        </div>
      </section>

      <section className="section" id="start">
        <div className="wrap">
          <Head title="One plugin, in front of React Compiler">
            Install it from npm and swap it in for <code>@vitejs/plugin-react</code>. Server rendering produces the same HTML, and
            hydration attaches the bindings afterwards. Version 0.1: a research prototype, not production-ready, and no Fast
            Refresh yet.
          </Head>
          <div className="split">
            <CodeBlock title="Terminal" code={INSTALL} plain />
            <CodeBlock title="vite.config.ts" code={VITE} />
          </div>
          <ul className="checks">
            <li>React 19 on the web</li>
            <li>Vite 7 or later, or Babel 8 with <code>@react-signal-compiler/compiler</code></li>
            <li>React Compiler optional, recommended</li>
            <li>Opt out anywhere with <code>'use no signals'</code></li>
            <li>See every decision with <code>report: 'summary'</code></li>
          </ul>
        </div>
      </section>

      <section className="section" id="limits">
        <div className="wrap">
          <Head title="What it won’t do">
            It keeps React in charge of the tree, so some things stay out of reach. These are the ones to know first.
          </Head>
          <div className="limits">
            {LIMITS.map(([t, b]) => (
              <div key={t}>
                <h3>{t}</h3>
                <p>{b}</p>
              </div>
            ))}
          </div>
          <p className="bench-note">
            <a href={`${REPO}#what-it-cannot-do`}>Everything it can’t do, and every known difference from React</a>
          </p>
        </div>
      </section>

      <section className="section" id="roadmap">
        <div className="wrap">
          <Head title="Roadmap">
            What is built, and what comes next. Each step keeps the same rule: take over a read only where the result is provably
            the same as React’s, and leave everything else to React.
          </Head>
          <div className="roadmap">
            {ROADMAP.map(([stage, kind, items]) => (
              <div key={stage}>
                <h3><i className={kind} />{stage}</h3>
                <ul>
                  {items.map(([t, d]) => (
                    <li key={t}>
                      <b>{t}</b>
                      <span>{d}</span>
                    </li>
                  ))}
                </ul>
              </div>
            ))}
          </div>
        </div>
      </section>

      <section className="closing">
        <div className="wrap">
          <h2>Try it on your own components</h2>
          <p>
            273 tests compare it with plain React after every interaction, but it is a research prototype, not on npm and not
            ready for production. Paste a component into the playground and see what it decides.
          </p>
          <div className="actions">
            <Link className="btn primary" href="/playground/editor/">Compile your own component</Link>
            <a className="btn" href={REPO}>View on GitHub</a>
          </div>
        </div>
      </section>
    </main>
  );
}

import type { ReactNode } from 'react';
import Link from 'next/link';
import { CodeBlock } from '@/components/CodeBlock';
import { DemoPanes } from '@/components/DemoPanes';
import { UpdateDiagram } from '@/components/UpdateDiagram';
import { highlight } from '@/components/highlight';
import { bench, examples } from '@/lib/data';
import { AUTHOR, AUTHOR_URL, DESCRIPTION, NAME, ORG, ORG_URL, REPO, SITE_URL } from '@/lib/site';

function Head({ title, children }: { title: ReactNode; children?: ReactNode }) {
  return (
    <div className="section-head">
      <h2>{title}</h2>
      {children && <p>{children}</p>}
    </div>
  );
}

const BENCH: [string, string][] = [
  ['list-select', 'Select a row in a list of 1,000'],
  ['drag', 'Drag a card among 300'],
  ['dashboard', 'Clock and progress bar in a large component'],
  ['form', 'Type into a 200-field form'],
  ['list-update', 'Edit 100 of 1,000 rows'],
  ['ticker', 'Live prices in a 2,500-cell table'],
  ['list-swap', 'Swap two rows'],
  ['list-plain-parent', 'Edit rows when the list itself is not compiled'],
  ['list-replace', 'Replace all 1,000 rows'],
];

const VITE = `// vite.config.ts
import { defineConfig } from 'vite';
import signals from '@react-signal-compiler/vite';

export default defineConfig({
  plugins: [signals({ reactCompiler: true })],
});`;

const CLONE = `git clone ${REPO}.git
cd react-signal-compiler
pnpm install
pnpm test`;

/** "4.9×" and "less", "1.5×" and "more", or "same": JavaScript of the baseline over ours. */
function Verdict({ x }: { x: number }) {
  if (x >= 1.1) return <span className="verdict win"><b>{x.toFixed(1)}×</b><small>less</small></span>;
  if (x <= 0.9) return <span className="verdict loss"><b>{(1 / x).toFixed(1)}×</b><small>more</small></span>;
  return <span className="verdict"><b>same</b></span>;
}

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

const LIMITS: [string, string][] = [
  ['Structure is still React’s', 'Adding, removing and moving elements goes through reconciliation, as it does today.'],
  ['Creating UI costs more', 'A new row pays for React’s elements and for its own bindings.'],
  ['No time slicing for bindings', 'startTransition and Suspense cannot hold back a value written directly.'],
  ['Form values stay with React', 'value, checked and selected are tracked, never written directly.'],
  ['Timers read the latest value', 'A callback that fires later sees the current state, not the state of the render that created it.'],
  ['Only useState is taken over', 'Redux, Zustand, Jotai, useReducer and context re-render as they do today. useState next to them is still compiled.'],
  ['Code it cannot see', 'Uncompiled components get plain values, and a component that spreads its props never accepts signals.'],
  ['Invisible to React’s tools', 'The Profiler does not show binding work, and react-dom’s flushSync does not flush bindings.'],
  ['Web only', 'Bindings write DOM nodes. React Native and Server Components are out of scope.'],
];

export default function Home() {
  const thermostat = examples.thermostat!;
  const scoreboard = examples.scoreboard!;
  const sierpinski = examples.sierpinski!;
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
          <a className="pill" href={REPO}>
            <span className="dot" />
            Research prototype, open source on GitHub
          </a>
          <h1>{NAME}</h1>
          <p className="subtitle">Fine-grained updates for the React you already write</p>
          <p className="lede">
            A compiler that turns <code>useState</code> into direct DOM updates wherever that is safe, and leaves the rest to
            React. No new APIs. It runs before React Compiler.
          </p>
          <div className="actions">
            <a className="btn primary" href="#start">Get started</a>
            <Link className="btn" href="/playground/">Open the playground</Link>
          </div>
          <p className="byline">
            By <a href={AUTHOR_URL}>{AUTHOR}</a> at <a href={ORG_URL}>{ORG}</a>
          </p>
          <p className="fineprint">An independent research project. Not affiliated with, or endorsed by, the React team or Meta.</p>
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

      <section className="section" id="compare">
        <div className="wrap">
          <Head title="One update, three ways">
            React re-runs the component that owns the state and every child it renders. React Compiler memoizes, so children whose
            props did not change are skipped. {NAME} goes one step further: the value becomes a signal, and the one DOM node that
            shows it is written directly.
          </Head>
          <UpdateDiagram />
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
              <p>State becomes a signal, and <code>hot</code> a computed value. Changing it no longer runs the component.</p>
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
        </div>
      </section>

      <section className="section">
        <div className="wrap">
          <Head title="React stays in charge">
            Every read of every piece of state is classified at build time. Where a value can be served without a render, it is.
            Where it can’t, the compiler steps aside, for that state in that component only.
          </Head>
          <div className="columns">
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

      <section className="section" id="lists">
        <div className="wrap">
          <Head title="Lists that update row by row">
            A keyed <code>map()</code> becomes a list whose rows receive their item as a signal. Scoring touches the rows whose
            score changed; selecting touches two rows’ class. Adding, removing and moving rows is still React’s job.
          </Head>
          <DemoPanes
            name="scoreboard"
            step="play"
            steps={80}
            interval={120}
            playLabel="Simulate updates"
            title={<><b>Scoreboard.tsx</b> &nbsp;300 memoized rows</>}
          />
          <div className="notes">
            <CodeBlock title="Scoreboard.tsx" code={scoreboard.source} tall />
          </div>
        </div>
      </section>

      <section className="section" id="triangle">
        <div className="wrap">
          <Head title="The triangle demo, in plain React">
            The Sierpinski triangle was first shown for React Fiber’s time slicing, and fine-grained frameworks such as Solid
            later rebuilt it to show they need none. Here it is as ordinary React: 729 dots, a scale that changes every frame, and
            every dot’s number changing each second. Hover the dots.
          </Head>
          <DemoPanes
            name="sierpinski"
            step="driver"
            steps={640}
            interval={16}
            playLabel="Simulate updates"
            title={<><b>Sierpinski.tsx</b> &nbsp;1,822 components, a new scale every frame</>}
          />
          <div className="notes">
            <CodeBlock title="Sierpinski.tsx" code={sierpinski.source} tall />
          </div>
        </div>
      </section>

      <section className="section" id="benchmarks">
        <div className="wrap">
          <Head title="Measured against React and React Compiler">
            The same apps, built three ways with React 19.3: plain React, React Compiler 1.0, and React Compiler with {NAME} in
            front. JavaScript per update, median of {bench.rounds} runs in Chromium. Faster where an update touches little of the
            page; slower where the page is being built.
          </Head>
          <div className="bench">
            <div className="bench-row bench-head" aria-hidden="true">
              <span />
              <span />
              <span className="verdict">vs React</span>
              <span className="verdict">vs React Compiler</span>
            </div>
            {BENCH.map(([key, label]) => {
              const s = bench.suites.find((x) => x.name === key);
              if (!s) return null;
              const react = s.variants.react.jsMs;
              const rc = s.variants['react-compiler'].jsMs;
              const sig = s.variants['signals+react-compiler'].jsMs;
              const max = Math.max(react, rc, sig) * 1.18;
              return (
                <div className="bench-row" key={key}>
                  <span className="what">{label}</span>
                  <div className="bars">
                    <div className="bar plain" style={{ width: `${(react / max) * 100}%` }} title="React"><span>{react.toFixed(2)} ms</span></div>
                    <div className="bar" style={{ width: `${(rc / max) * 100}%` }} title="React Compiler"><span>{rc.toFixed(2)} ms</span></div>
                    <div className="bar ours" style={{ width: `${(sig / max) * 100}%` }} title={`React Compiler + ${NAME}`}><span>{sig.toFixed(2)} ms</span></div>
                  </div>
                  <Verdict x={react / sig} />
                  <Verdict x={rc / sig} />
                </div>
              );
            })}
          </div>
          <div className="bench-key">
            <span><i className="plain" />React</span>
            <span><i />React Compiler</span>
            <span><i className="ours" />React Compiler + {NAME}</span>
          </div>
          <p className="bench-note">
            Plain React is the same source with no compiler; the list’s rows use memo, as a tuned app would. React Compiler alone
            helps most on the large component. New rows pay for React’s elements and for their own bindings, so creating UI costs
            more. Layout and paint are the same in every build and often take most of a frame.{' '}
            <a href={`${REPO}/tree/main/bench`}>Benchmark code and full results</a>
          </p>
        </div>
      </section>

      <section className="section" id="start">
        <div className="wrap">
          <Head title="One plugin, in front of React Compiler">
            Server rendering produces the same HTML, and hydration attaches the bindings afterwards. The packages are not on npm
            yet; clone the repository to try it.
          </Head>
          <div className="split">
            <CodeBlock title="vite.config.ts" code={VITE} />
            <CodeBlock title="Terminal" code={CLONE} plain />
          </div>
          <ul className="checks">
            <li>React 19 on the web</li>
            <li>Babel 8, through Vite or your own config</li>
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

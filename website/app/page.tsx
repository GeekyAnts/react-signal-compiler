import type { ReactNode } from 'react';
import Link from 'next/link';
import { CodeBlock } from '@/components/CodeBlock';
import { DemoPanes } from '@/components/DemoPanes';
import { Logo } from '@/components/Logo';
import { bench, examples } from '@/lib/data';
import { NAME, REPO } from '@/lib/site';

function Section({ id, alt, title, lead, children }: { id?: string; alt?: boolean; title: string; lead: ReactNode; children?: ReactNode }) {
  return (
    <section id={id} className={alt ? 'section alt' : 'section'}>
      <div className="section-inner">
        <h2>{title}</h2>
        <p className="lead">{lead}</p>
        {children}
      </div>
    </section>
  );
}

function Hero() {
  return (
    <section className="hero">
      <Logo size={88} />
      <h1>{NAME}</h1>
      <p className="tagline">Fine-grained updates for the React you already write.</p>
      <p className="intro">
        A build step that turns <code>useState</code> into direct DOM updates wherever that is safe, and leaves everything
        else to React. No new APIs to learn. It runs before React Compiler.
      </p>
      <div className="cta">
        <a className="button primary" href="#start">Get started</a>
        <Link className="button" href="/playground/">Open the playground</Link>
      </div>
      <p className="disclaimer">An independent research project. Not affiliated with, or endorsed by, the React team or Meta.</p>
    </section>
  );
}

const CASES: { title: string; examples: string[]; body: string; tone: 'bound' | 'passed' | 'react' }[] = [
  {
    tone: 'bound',
    title: 'Written to the DOM',
    examples: ['{temp}°C', "className={hot ? 'hot' : ''}", 'style={{ width }}'],
    body: 'Text, attributes and style properties update in place. The component does not run.',
  },
  {
    tone: 'passed',
    title: 'Passed along as signals',
    examples: ['<Meter value={load} />', 'items.map((item) => <Row key={item.id} … />)', '{count > 5 && <Badge />}'],
    body: 'Props reach compiled children without re-rendering the parent, list rows get their item as a signal, and a condition re-renders only when it flips.',
  },
  {
    tone: 'react',
    title: 'Left to React',
    examples: ['useEffect(…, [count])', '<input value={query} />', '{open ? <A /> : <B />}'],
    body: 'Effect dependencies, form values, elements chosen by a value: that state stays useState, in that component only, and behaves exactly as before.',
  },
];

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

function Benchmarks() {
  return (
    <Section
      id="benchmarks"
      title="Measured against React Compiler"
      lead={
        <>
          The same apps, built with React 19.3 and React Compiler 1.0, with and without {NAME}. JavaScript time per
          update, median of {bench.rounds} runs in Chromium. It is faster where an update touches little of the page, and
          slower where the page is being built.
        </>
      }
    >
      <div className="bench">
        {BENCH.map(([key, label]) => {
          const s = bench.suites.find((x) => x.name === key);
          if (!s) return null;
          const rc = s.variants['react-compiler'].jsMs;
          const sig = s.variants['signals+react-compiler'].jsMs;
          const max = Math.max(rc, sig);
          const x = s.jsSpeedup;
          const verdict = x >= 1.1 ? `${x.toFixed(1)}× less` : x <= 0.9 ? `${(1 / x).toFixed(1)}× more` : 'same';
          return (
            <div className="bench-row" key={key}>
              <div className="bench-label">
                <span>{label}</span>
                <b className={x >= 1.1 ? 'win' : x <= 0.9 ? 'loss' : ''}>{verdict}</b>
              </div>
              <div className="bars">
                <div className="bar rc" style={{ width: `${(rc / max) * 100}%` }}><span>{rc.toFixed(2)} ms</span></div>
                <div className="bar sig" style={{ width: `${(sig / max) * 100}%` }}><span>{sig.toFixed(2)} ms</span></div>
              </div>
            </div>
          );
        })}
        <div className="legend">
          <span><i className="rc" /> React Compiler</span>
          <span><i className="sig" /> React Compiler + {NAME}</span>
        </div>
      </div>
      <p className="small">
        New rows pay for React’s elements and for their own bindings, so creating UI costs more. Layout and paint are the
        same in every build and often take most of a frame. <a href={`${REPO}/tree/main/bench`}>Benchmark code and full results</a>.
      </p>
    </Section>
  );
}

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

const LIMITS: [string, string][] = [
  ['Structure is still React’s', 'Adding, removing and moving elements goes through reconciliation, as it does today.'],
  ['Creating UI costs more', 'A new row pays for React’s elements and for its own bindings.'],
  ['No time slicing for bindings', 'startTransition and Suspense cannot hold back a value written directly.'],
  ['Form values stay with React', 'value, checked and selected are tracked, never written directly.'],
  ['Timers read the latest value', 'A callback that fires later sees the current state, not the state of the render that created it.'],
  ['Web only', 'Bindings write DOM nodes. React Native and Server Components are out of scope.'],
];

export default function Home() {
  const thermostat = examples.thermostat!;
  const scoreboard = examples.scoreboard!;
  return (
    <main>
      <Hero />

      <Section
        title="Write the React you already write"
        lead={
          <>
            This is an ordinary component: some state, a value derived from it, an event handler. Drag either slider. With
            React Compiler alone, the component re-renders on every change. With {NAME} it renders once, and each change
            writes only the text, the class and the width it affects.
          </>
        }
      >
        <div className="example">
          <CodeBlock title="Thermostat.tsx" code={thermostat.source} />
          <DemoPanes name="thermostat" step="sweep" steps={120} interval={40} playLabel="Drag both sliders for me" />
        </div>
      </Section>

      <Section
        alt
        id="how"
        title="Your component, compiled"
        lead={
          <>
            The compiler keeps your component and changes where its state goes. A value that only reaches text, attributes
            or styles becomes a signal, and the elements it reaches get bindings. The virtual DOM still receives the current
            value, so React and the page never disagree.
          </>
        }
      >
        <div className="compare">
          <CodeBlock title="What you write" code={thermostat.source} />
          <CodeBlock title={`What ${NAME} emits`} code={thermostat.signals} tall />
        </div>
        <div className="notes">
          <div>
            <h3>Signals, not re-renders</h3>
            <p><code>useState</code> becomes <code>useSignalState</code>, and <code>hot</code> becomes a computed value.</p>
          </div>
          <div>
            <h3>Bindings for what changes</h3>
            <p><code>useBind</code> writes the reading, the class and the width, with React DOM’s own rules.</p>
          </div>
          <div>
            <h3>Handlers see a snapshot</h3>
            <p>Reads in handlers return the committed value, so <code>setTemp(temp + 1)</code> behaves exactly as in React.</p>
          </div>
        </div>
      </Section>

      <Section
        title="React stays in charge"
        lead={
          <>
            Every read of every piece of state is classified at build time. Where a value can be served without a render, it
            is. Where it can’t, the compiler steps aside. Nothing changes in how you write components.
          </>
        }
      >
        <div className="cases">
          {CASES.map((c) => (
            <div key={c.title} className={`case ${c.tone}`}>
              <h3>{c.title}</h3>
              <ul>
                {c.examples.map((e) => (
                  <li key={e}><code>{e}</code></li>
                ))}
              </ul>
              <p>{c.body}</p>
            </div>
          ))}
        </div>
      </Section>

      <Section
        alt
        title="Lists that update row by row"
        lead={
          <>
            A keyed <code>map()</code> becomes a list whose rows receive their item as a signal. Scoring touches the rows
            whose score changed; selecting touches two rows’ class. Adding, removing and moving rows is still React’s job.
          </>
        }
      >
        <div className="example">
          <CodeBlock title="Scoreboard.tsx" code={scoreboard.source} tall />
          <DemoPanes name="scoreboard" step="play" steps={80} interval={120} playLabel="Score and select for me" />
        </div>
      </Section>

      <Benchmarks />

      <Section
        alt
        id="start"
        title="Add it to your build"
        lead={
          <>
            One plugin, in front of React Compiler. Server rendering produces the same HTML, and hydration attaches the
            bindings afterwards. The packages are not on npm yet; clone the repository to try it.
          </>
        }
      >
        <div className="compare">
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
      </Section>

      <Section title="Know the limits" lead={<>It keeps React in charge of the tree, so some things stay out of reach. These are the ones to know first.</>}>
        <div className="limits">
          {LIMITS.map(([t, b]) => (
            <div key={t}>
              <h3>{t}</h3>
              <p>{b}</p>
            </div>
          ))}
        </div>
        <p className="small">
          <a href={`${REPO}#what-it-cannot-do`}>Everything it can’t do, and every known difference from React</a>.
        </p>
      </Section>

      <section className="tryit">
        <Logo size={56} />
        <h2>Try it on your own components</h2>
        <p>
          It is a research prototype: 268 tests compare it with plain React after every interaction, but it is not on npm
          and not ready for production. Paste a component into the playground and see what it decides.
        </p>
        <div className="cta">
          <Link className="button primary" href="/playground/editor/">Compile your own component</Link>
          <a className="button" href={REPO}>View on GitHub</a>
        </div>
      </section>
    </main>
  );
}

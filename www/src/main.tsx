import type { ReactNode } from 'react';
import { createRoot } from 'react-dom/client';
import { bench, demos } from 'virtual:www';
import { CodeBlock } from './code';
import { SideBySide } from './demo';
import './styles.css';

const REPO = 'https://github.com/GeekyAnts/react-signal-compiler';

function Logo({ size = 28 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 32 32" aria-hidden="true" className="logo">
      <path d="M3 17c3.5 0 3.5-9 7-9s3.5 16 7 16 3.5-12 7-12" />
      <circle cx="27.5" cy="12" r="3.5" />
    </svg>
  );
}

function Nav() {
  return (
    <header className="nav">
      <div className="nav-inner">
        <a href="#top" className="brand">
          <Logo />
          <span>React Signal Compiler</span>
        </a>
        <nav>
          <a href="#how">How it works</a>
          <a href="#benchmarks">Benchmarks</a>
          <a href="#start">Get started</a>
          <a href="./playground/">Playground</a>
          <a href={REPO} className="gh">GitHub</a>
        </nav>
      </div>
    </header>
  );
}

function Hero() {
  return (
    <section className="hero" id="top">
      <Logo size={88} />
      <h1>React Signal Compiler</h1>
      <p className="tagline">Fine-grained updates for the React you already write.</p>
      <p className="intro">
        A build step that turns <code>useState</code> into direct DOM updates wherever that is safe, and leaves everything
        else to React. No new APIs to learn. It runs before React Compiler.
      </p>
      <div className="cta">
        <a className="button primary" href="#start">Get started</a>
        <a className="button" href="#how">See how it works</a>
      </div>
      <p className="disclaimer">
        An independent research project. Not affiliated with, or endorsed by, the React team or Meta.
      </p>
    </section>
  );
}

function Section({ id, alt, title, children, lead }: { id?: string; alt?: boolean; title: string; lead: ReactNode; children?: ReactNode }) {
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

/** Move the slider in a pane, as dragging it would. */
function sweep(el: HTMLElement, i: number) {
  const input = el.querySelector('input[type=range]') as HTMLInputElement | null;
  if (!input) return;
  const t = (i % 60) / 59;
  input.value = String(Math.round(10 + 25 * (t < 0.5 ? t * 2 : 2 - t * 2)));
  input.dispatchEvent(new Event('input', { bubbles: true }));
}

/** Alternate scoring and selecting in a pane. */
function play(el: HTMLElement, i: number) {
  const buttons = el.querySelectorAll('.actions button');
  (buttons[i % 2] as HTMLButtonElement | undefined)?.click();
}

function WriteReact() {
  return (
    <Section
      title="Write the React you already write"
      lead={
        <>
          This is an ordinary component: some state, a value derived from it, an event handler. Drag either slider. With
          React Compiler alone, the component re-renders on every change. With React Signal Compiler it renders once, and
          each change writes only the text, the class and the width it affects.
        </>
      }
    >
      <div className="example">
        <CodeBlock title="Thermostat.tsx" code={demos.thermostat.source} />
        <SideBySide name="thermostat" step={sweep} steps={120} interval={40} playLabel="Drag both sliders for me" />
      </div>
    </Section>
  );
}

function CompilesTo() {
  return (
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
        <CodeBlock title="What you write" code={demos.thermostat.source} />
        <CodeBlock title="What React Signal Compiler emits" code={demos.thermostat.compiled} tall />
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

function StaysReact() {
  return (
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
  );
}

function Lists() {
  return (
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
        <CodeBlock title="Scoreboard.tsx" code={demos.scoreboard.source} tall />
        <SideBySide name="scoreboard" step={play} steps={80} interval={120} playLabel="Score and select for me" />
      </div>
    </Section>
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

function Benchmarks() {
  return (
    <Section
      id="benchmarks"
      title="Measured against React Compiler"
      lead={
        <>
          The same apps, built with React 19.3 and React Compiler 1.0, with and without React Signal Compiler. JavaScript
          time per update, median of {bench.rounds} runs in Chromium. It is faster where an update touches little of the
          page, and slower where the page is being built.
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
          <span><i className="sig" /> React Compiler + React Signal Compiler</span>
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

function GetStarted() {
  return (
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
  );
}

const LIMITS: [string, string][] = [
  ['Structure is still React’s', 'Adding, removing and moving elements goes through reconciliation, as it does today.'],
  ['Creating UI costs more', 'A new row pays for React’s elements and for its own bindings.'],
  ['No time slicing for bindings', 'startTransition and Suspense cannot hold back a value written directly.'],
  ['Form values stay with React', 'value, checked and selected are tracked, never written directly.'],
  ['Timers read the latest value', 'A callback that fires later sees the current state, not the state of the render that created it.'],
  ['Web only', 'Bindings write DOM nodes. React Native and Server Components are out of scope.'],
];

function Limits() {
  return (
    <Section
      title="Know the limits"
      lead={<>It keeps React in charge of the tree, so some things stay out of reach. These are the ones to know first.</>}
    >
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
  );
}

function TryIt() {
  return (
    <section className="tryit">
      <Logo size={56} />
      <h2>Try it on your own components</h2>
      <p>
        It is a research prototype: 268 tests compare it with plain React after every interaction, but it is not on npm
        and not ready for production. Read the code, run the benchmarks, and see what it decides for your app.
      </p>
      <div className="cta">
        <a className="button primary" href={REPO}>View on GitHub</a>
        <a className="button" href="./playground/">Open the playground</a>
      </div>
    </section>
  );
}

function Footer() {
  return (
    <footer className="footer">
      <div className="footer-inner">
        <div className="footer-brand">
          <a href="#top" className="brand">
            <Logo />
            <span>React Signal Compiler</span>
          </a>
          <p>
            An independent research project by GeekyAnts. It is not affiliated with, sponsored by, or endorsed by Meta or
            the React team. React is a trademark of Meta Platforms, Inc.
          </p>
        </div>
        <div>
          <h4>Learn</h4>
          <a href="#how">How it works</a>
          <a href="#benchmarks">Benchmarks</a>
          <a href="#start">Get started</a>
          <a href="./playground/">Playground</a>
        </div>
        <div>
          <h4>Project</h4>
          <a href={REPO}>GitHub</a>
          <a href={`${REPO}/blob/main/SPEC.md`}>Technical spec</a>
          <a href={`${REPO}/blob/main/RESEARCH.md`}>Prior art</a>
          <a href={`${REPO}/tree/main/tests/fixtures`}>Test fixtures</a>
        </div>
      </div>
    </footer>
  );
}

function App() {
  return (
    <>
      <Nav />
      <main>
        <Hero />
        <WriteReact />
        <CompilesTo />
        <StaysReact />
        <Lists />
        <Benchmarks />
        <GetStarted />
        <Limits />
        <TryIt />
      </main>
      <Footer />
    </>
  );
}

createRoot(document.getElementById('root')!).render(<App />);

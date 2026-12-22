import type { Metadata } from 'next';
import Link from 'next/link';
import { AppBar } from '@/components/AppBar';
import { VerdictIcon } from '@/components/Icons';
import { timings } from '@/lib/data';
import { EXAMPLES } from '@/lib/examples';
import { verdict } from '@/lib/verdict';
import { pageMetadata } from '@/lib/seo';
import { NAME, REACT_SCAN } from '@/lib/site';

const description = `${EXAMPLES.length} React examples, each built with React Compiler alone and with ${NAME} in front, running side by side with re-render highlights and timing in your browser.`;

export const metadata: Metadata = pageMetadata({ path: '/playground/', title: 'Playground', description });

export default function PlaygroundHome() {
  return (
    <>
      <AppBar />
      <div className="app-content">
        <h1 className="page-title">Every example, built twice</h1>
        <p className="page-intro">
          Each example is compiled when this site is built: once with React Compiler alone, once with {NAME} in front of it.
          Both run side by side in your browser, with renders highlighted as they happen, in the style of{' '}
          <a href={REACT_SCAN} className="link">React Scan</a>. Interact with either build, simulate
          updates through both, or time them, then read what the compiler decided and what it emitted.
        </p>
        <div className="cards">
          {EXAMPLES.map((e, i) => {
            const t = timings.examples[e.slug];
            const v = t && verdict(t.rc, t.signals);
            const vReact = t && verdict(t.react, t.signals);
            return (
              <Link key={e.slug} href={`/playground/${e.slug}/`} className="card">
                <span className="glyph">{String(i + 1).padStart(2, '0')}</span>
                <b>{e.title}</b>
                <span>{e.summary}</span>
                {v && vReact && (
                  <span className={`card-x ${v.kind}`}>
                    <strong>
                      <VerdictIcon kind={v.kind} size={18} />
                      {v.kind === 'same' ? 'Same' : v.x}
                    </strong>
                    <span>
                      {v.kind === 'same' ? 'JS time as React Compiler' : `${v.word} JS time than React Compiler`}
                      <small>{vReact.kind === 'same' ? 'same as plain React' : `${vReact.x} ${vReact.word} than plain React`}</small>
                    </span>
                  </span>
                )}
              </Link>
            );
          })}
          <Link href="/playground/editor/" className="card">
            <span className="glyph">+</span>
            <b>Compile your own</b>
            <span>Paste a component and run both builds</span>
          </Link>
        </div>
        {timings.date && (
          <p className="cards-note">
            JavaScript execution time per update with {NAME} in front of React Compiler, from each example’s timed test: {timings.browser} on an{' '}
            {timings.machine}, {new Date(timings.date).toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric' })}. These time
            updates only: building new UI costs more with {NAME}, as the <Link href="/#benchmarks" className="link">benchmarks</Link> show.
            Every example page runs the same test in your browser.
          </p>
        )}
      </div>
    </>
  );
}

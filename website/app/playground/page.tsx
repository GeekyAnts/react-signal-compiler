import type { Metadata } from 'next';
import Link from 'next/link';
import { AppBar } from '@/components/AppBar';
import { EXAMPLES } from '@/lib/examples';
import { pageMetadata } from '@/lib/seo';
import { NAME } from '@/lib/site';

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
          Both run side by side in your browser, with renders highlighted as they happen. Interact with either build, simulate
          updates through both, or time them, then read what the compiler decided and what it emitted.
        </p>
        <div className="cards">
          {EXAMPLES.map((e, i) => (
            <Link key={e.slug} href={`/playground/${e.slug}/`} className="card">
              <span className="glyph">{String(i + 1).padStart(2, '0')}</span>
              <b>{e.title}</b>
              <span>{e.summary}</span>
            </Link>
          ))}
          <Link href="/playground/editor/" className="card">
            <span className="glyph">+</span>
            <b>Compile your own</b>
            <span>Paste a component and run both builds</span>
          </Link>
        </div>
      </div>
    </>
  );
}

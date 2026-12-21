import type { Metadata } from 'next';
import Link from 'next/link';
import { EXAMPLES } from '@/lib/examples';
import { NAME } from '@/lib/site';

export const metadata: Metadata = { title: 'Playground' };

export default function PlaygroundHome() {
  return (
    <>
      <header className="page-head">
        <p className="eyebrow">Playground</p>
        <h1>Every example, built twice</h1>
        <p className="page-intro">
          Each example below is compiled when this site is built: once with React Compiler alone, once with {NAME} in
          front of it. Both builds run side by side in your browser. Interact with either one, stream updates, or run a
          timed test, and read exactly what the compiler decided and emitted.
        </p>
      </header>
      <div className="cards">
        {EXAMPLES.map((e) => (
          <Link key={e.slug} href={`/playground/${e.slug}/`} className="card">
            <b>{e.title}</b>
            <span>{e.summary}</span>
          </Link>
        ))}
        <Link href="/playground/editor/" className="card ours">
          <b>Compile your own</b>
          <span>Paste a component and run both builds</span>
        </Link>
      </div>
    </>
  );
}

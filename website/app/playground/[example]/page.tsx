import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { CodeTabs } from '@/components/CodeTabs';
import { ExampleRunner } from '@/components/ExampleRunner';
import { ReportTable } from '@/components/ReportTable';
import { highlight } from '@/components/highlight';
import { examples } from '@/lib/data';
import { EXAMPLES, exampleBySlug } from '@/lib/examples';
import { NAME } from '@/lib/site';

export const dynamicParams = false;

export function generateStaticParams() {
  return EXAMPLES.map((e) => ({ example: e.slug }));
}

export async function generateMetadata({ params }: { params: Promise<{ example: string }> }): Promise<Metadata> {
  const meta = exampleBySlug((await params).example);
  return { title: meta ? `${meta.title} – Playground` : 'Playground' };
}

export default async function ExamplePage({ params }: { params: Promise<{ example: string }> }) {
  const meta = exampleBySlug((await params).example);
  if (!meta) notFound();
  const data = examples[meta.module]!;
  const index = EXAMPLES.indexOf(meta);
  const prev = EXAMPLES[index - 1];
  const next = EXAMPLES[index + 1];
  const tabs = [
    { key: 'source', label: 'Source', file: `${meta.module}.tsx`, text: data.source },
    { key: 'signals', label: `${NAME} output`, file: 'after @react-signal-compiler/compiler', text: data.signals },
    { key: 'signalsRc', label: 'Then React Compiler', file: 'after @react-signal-compiler/compiler, then React Compiler', text: data.signalsRc },
    { key: 'rc', label: 'React Compiler alone', file: 'after babel-plugin-react-compiler', text: data.rc },
  ].map((t) => ({ ...t, html: highlight(t.text) }));
  return (
    <>
      <header className="page-head">
        <p className="eyebrow">Example {index + 1} of {EXAMPLES.length}</p>
        <h1>{meta.title}</h1>
        <p className="page-intro">{meta.intro}</p>
      </header>
      <ExampleRunner name={meta.module} step={meta.step} />
      <h2 className="sub">What the compiler decided</h2>
      <ReportTable report={data.report} />
      <h2 className="sub">The code</h2>
      <CodeTabs tabs={tabs} />
      <nav className="pager" aria-label="Examples">
        {prev ? (
          <Link href={`/playground/${prev.slug}/`}>
            <span>Previous</span>
            <b>{prev.title}</b>
          </Link>
        ) : (
          <span />
        )}
        {next ? (
          <Link href={`/playground/${next.slug}/`} className="next">
            <span>Next</span>
            <b>{next.title}</b>
          </Link>
        ) : (
          <Link href="/playground/editor/" className="next">
            <span>Next</span>
            <b>Compile your own</b>
          </Link>
        )}
      </nav>
    </>
  );
}

import type { Metadata } from 'next';
import { pageMetadata } from '@/lib/seo';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { AppBar } from '@/components/AppBar';
import { CodeTabs } from '@/components/CodeTabs';
import { BallsLab } from '@/components/BallsLab';
import { ExampleRunner } from '@/components/ExampleRunner';
import { ReportTable } from '@/components/ReportTable';
import { highlight } from '@/components/highlight';
import { examples, timings } from '@/lib/data';
import { EXAMPLES, exampleBySlug } from '@/lib/examples';
import { NAME, REPO } from '@/lib/site';

export const dynamicParams = false;

/** The timed test's result for this example when the site was built, if it has one. */
function measuredFor(slug: string) {
  const t = timings.examples[slug];
  if (!t || !timings.date) return undefined;
  const date = new Date(timings.date).toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric' });
  return { ...t, where: `${timings.browser} on an ${timings.machine}, ${date}` };
}

export function generateStaticParams() {
  return EXAMPLES.map((e) => ({ example: e.slug }));
}

export async function generateMetadata({ params }: { params: Promise<{ example: string }> }): Promise<Metadata> {
  const meta = exampleBySlug((await params).example);
  if (!meta) return { title: 'Playground' };
  return pageMetadata({
    path: `/playground/${meta.slug}/`,
    title: `${meta.title} – Playground`,
    description: `${meta.summary}, built with React Compiler alone and with ${NAME}. ${meta.intro}`,
  });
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
    { key: 'signals', label: `${NAME}`, file: 'after @react-signal-compiler/compiler', text: data.signals },
    { key: 'signalsRc', label: 'Then React Compiler', file: 'after @react-signal-compiler/compiler, then React Compiler', text: data.signalsRc },
    { key: 'rc', label: 'React Compiler alone', file: 'after babel-plugin-react-compiler', text: data.rc },
  ].map((t) => ({ ...t, html: highlight(t.text) }));
  return (
    <>
      <AppBar crumb={meta.title}>
        <a className="btn sm" href={`${REPO}/blob/main/website/examples/${meta.module}.tsx`}>View source</a>
      </AppBar>
      <div className="app-content">
        <h1 className="page-title">{meta.title}</h1>
        <p className="page-intro">{meta.intro}</p>
        <div className="block">
          {meta.lab === 'balls' ? (
            <BallsLab height={meta.height} measured={measuredFor(meta.slug)} />
          ) : (
            <ExampleRunner name={meta.module} step={meta.step} height={meta.height} measured={measuredFor(meta.slug)} />
          )}
        </div>
        <div className="block">
          <h2 className="block-title">What the compiler decided</h2>
          <ReportTable report={data.report} />
        </div>
        <div className="block">
          <h2 className="block-title">Code</h2>
          <CodeTabs tabs={tabs} />
        </div>
        <nav className="pager" aria-label="Examples">
          {prev && (
            <Link href={`/playground/${prev.slug}/`}>
              <span>Previous</span>
              <b>{prev.title}</b>
            </Link>
          )}
          <Link href={next ? `/playground/${next.slug}/` : '/playground/editor/'} className="next">
            <span>Next</span>
            <b>{next ? next.title : 'Compile your own'}</b>
          </Link>
        </nav>
      </div>
    </>
  );
}

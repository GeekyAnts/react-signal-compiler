import { useState } from 'react';
import { highlight } from './highlight';

// ---------------------------------------------------------------------------
// Code views

export function Code({ code, label, plain = false }: { code: string; label: string; plain?: boolean }) {
  const [copied, setCopied] = useState(false);
  return (
    <div className="code">
      <div className="label">
        <span>{label}</span>
        <button
          onClick={() => {
            navigator.clipboard?.writeText(code).then(
              () => {
                setCopied(true);
                setTimeout(() => setCopied(false), 1200);
              },
              () => {},
            );
          }}
        >
          {copied ? 'Copied' : 'Copy'}
        </button>
      </div>
      {plain ? <pre>{code}</pre> : <pre dangerouslySetInnerHTML={{ __html: highlight(code) }} />}
    </div>
  );
}

export type Report = {
  components: {
    name: string;
    skipped?: string;
    rowOf?: string;
    inlined?: boolean;
    signals: { name: string; source: string; status: string; reads: { kind: string; rule?: string; reason?: string; line: number }[] }[];
  }[];
};

const KIND_LABEL: Record<string, string> = {
  content: 'only child → text',
  textNode: 'text node',
  text: '$Text leaf',
  textExpr: '$Text leaf',
  attr: 'attribute',
  style: 'style',
  snapshot: 'handler snapshot',
  derived: 'feeds a computed',
  prop: 'passed to a child',
  capture: 'used by list rows',
  each: 'list array ($For)',
  tracked: 'tracked narrowly',
  type: 'type only',
};

export function ReportTable({ report }: { report: Report }) {
  const rows = report.components.flatMap((c) =>
    c.signals.map((s) => ({ c: c.rowOf ? `${c.name} (${c.inlined ? 'row props of' : 'row of'} ${c.rowOf})` : c.name, s })),
  );
  if (!rows.length) return <p className="muted">No state to compile here.</p>;
  return (
    <div className="scroll">
      <table className="data">
        <thead>
          <tr>
            <th>Component</th>
            <th>Value</th>
            <th>Result</th>
            <th>Reads</th>
          </tr>
        </thead>
        <tbody>
          {rows.map(({ c, s }) => (
            <tr key={c + s.name}>
              <td>{c}</td>
              <td>
                <code>{s.name}</code>
                <span className="muted small">{s.source === 'derived' ? ' derived' : s.source === 'prop' ? ' prop' : ''}</span>
              </td>
              <td>
                <span className={s.status === 'fine-grained' ? 'tag bound' : 'tag deopt'}>
                  {s.status === 'fine-grained'
                    ? s.source === 'prop'
                      ? 'accepts a signal'
                      : s.reads.some((r) => r.kind === 'tracked')
                        ? 'bound, tracked narrowly'
                        : 'bound'
                    : s.status === 'unread'
                      ? 'never read'
                      : 'React re-renders'}
                </span>
              </td>
              <td className="small">
                {s.reads
                  .map((r) => (r.kind === 'deopt' ? `line ${r.line}: ${r.reason} (${r.rule})` : `line ${r.line}: ${KIND_LABEL[r.kind] ?? r.kind}`))
                  .join(' · ')}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}


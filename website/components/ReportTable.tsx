import type { Report } from '@/lib/data';

const KIND: Record<string, string> = {
  content: 'only child: text',
  textNode: 'text node',
  text: '$Text leaf',
  textExpr: '$Text leaf',
  attr: 'attribute',
  style: 'style',
  snapshot: 'handler',
  derived: 'feeds a computed',
  prop: 'passed to a child',
  capture: 'used by list rows',
  each: 'list array',
  tracked: 'tracked narrowly',
  type: 'type only',
};

function verdict(s: Report['components'][number]['signals'][number]): [string, string] {
  if (s.status === 'fine-grained') {
    if (s.source === 'prop') return ['accepts a signal', 'good'];
    return s.reads.some((r) => r.kind === 'tracked') ? ['signal, tracked narrowly', 'good'] : ['signal', 'good'];
  }
  if (s.status === 'unread') return ['never read', 'muted'];
  return ['stays useState', 'react'];
}

/** What the compiler decided for each piece of state, read by read. */
export function ReportTable({ report }: { report: Report }) {
  const rows = report.components.flatMap((c) =>
    c.signals.map((s) => ({ component: c.rowOf ? `${c.name}` : c.name, row: c.rowOf ? (c.inlined ? `row props of ${c.rowOf}` : `row of ${c.rowOf}`) : '', s })),
  );
  if (!rows.length) return <p className="muted">No state to compile here.</p>;
  return (
    <div className="table-scroll">
      <table className="report">
        <thead>
          <tr>
            <th>Component</th>
            <th>Value</th>
            <th>Became</th>
            <th>Reads</th>
          </tr>
        </thead>
        <tbody>
          {rows.map(({ component, row, s }) => {
            const [label, tone] = verdict(s);
            return (
              <tr key={component + s.name}>
                <td>
                  {component}
                  {row && <small>{row}</small>}
                </td>
                <td>
                  <code>{s.name}</code>
                  {s.source !== 'state' && <small>{s.source}</small>}
                </td>
                <td><span className={`tag ${tone}`}>{label}</span></td>
                <td className="reads">
                  {s.reads.map((r, i) => (
                    <span key={i}>{r.kind === 'deopt' ? `line ${r.line}: ${r.reason} (${r.rule})` : `line ${r.line}: ${KIND[r.kind] ?? r.kind}`}</span>
                  ))}
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}

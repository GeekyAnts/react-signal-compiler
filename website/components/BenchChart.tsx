// The benchmark as one self-contained card: title, legend, two thick bars per
// result and the multiplier, with the project's name and address at the foot
// so a screenshot of it stands on its own.
import { Logo } from './Logo';
import { VerdictIcon } from './Icons';
import { fmtTime, fmtX, verdict } from '@/lib/verdict';
import { NAME, SITE_URL } from '@/lib/site';

export interface BenchRow {
  key: string;
  title: string;
  detail: string;
  react: number;
  rc: number;
  ours: number;
}

/** Below this share of the row, a bar's label goes after the bar instead of inside it. */
const INSIDE = 34;

export function BenchChart({ rows, subtitle }: { rows: BenchRow[]; subtitle: string }) {
  const best = Math.max(...rows.map((r) => r.rc / r.ours));
  return (
    <figure className="bench-card" id="benchmark-card">
      <div className="bench-card-head">
        <div>
          <h3>Up to {fmtX(best)} less JavaScript execution time</h3>
          <p>{subtitle}</p>
        </div>
        <div className="bench-legend">
          <span><i className="rc" />React Compiler</span>
          <span><i className="ours" />With {NAME}</span>
        </div>
      </div>
      <div className="bench-rows">
        {rows.map((r) => {
          const max = Math.max(r.rc, r.ours);
          const rcPct = (r.rc / max) * 100;
          const oursPct = (r.ours / max) * 100;
          const v = verdict(r.rc, r.ours);
          const vReact = verdict(r.react, r.ours);
          return (
            <div className={`bench-row ${v.kind}`} key={r.key}>
              <div className="bench-what">
                <b>{r.title}</b>
                <span>{r.detail}</span>
              </div>
              <div className="bench-bars">
                <div className={rcPct < INSIDE ? 'bench-bar rc out' : 'bench-bar rc'} style={{ width: `${rcPct}%` }}>
                  <span>{fmtTime(r.rc)}</span>
                </div>
                <div className={oursPct < INSIDE ? 'bench-bar ours out' : 'bench-bar ours'} style={{ width: `${oursPct}%` }}>
                  <span>{fmtTime(r.ours)}</span>
                </div>
              </div>
              <div className={`bench-verdict ${v.kind}`}>
                <span className="x">
                  <VerdictIcon kind={v.kind} />
                  {v.kind === 'same' ? 'same' : <>{v.x} <em>{v.word}</em></>}
                </span>
                <small>{vReact.kind === 'same' ? 'same as plain React' : `${vReact.x} ${vReact.word} than plain React`}</small>
              </div>
            </div>
          );
        })}
      </div>
      <figcaption className="bench-card-foot">
        <span className="brand"><Logo size={20} />{NAME}</span>
        <span>Independent project, not affiliated with the React team</span>
        <span>{SITE_URL.replace('https://', '')}</span>
      </figcaption>
    </figure>
  );
}

// Derived values read once by a DOM binding are folded into it (no computed):
// a style, a class, text content, one that reads another derived value, and
// one inside a keyed remount. Values read twice, or with calls in them, keep
// their computeds. `open` is render-tracked, so App also re-renders.
import { useState } from 'react';
import { track } from 'test-utils';

export function App() {
  track('App');
  const [n, setN] = useState(1);
  const [open, setOpen] = useState(false);
  const [epoch, setEpoch] = useState(0);
  const pct = (n / 10) * 100;
  const cls = n > 3 ? 'hot' : 'cold';
  const label = n * 2;
  const doubled = n * 3;
  const big = doubled > 9 ? 'big' : 'small';
  const rounded = Math.round(n * 1.5);
  const names = ['a', 'b', 'c', 'd', 'e'].slice(0, n).join(',');
  return (
    <div>
      <button data-testid="inc" onClick={() => setN(n + 1)}>inc</button>
      <button data-testid="dec" onClick={() => setN(n - 1)}>dec</button>
      <button data-testid="open" onClick={() => setOpen(!open)}>open</button>
      <button data-testid="remount" onClick={() => setEpoch(epoch + 1)}>remount</button>
      <div data-testid="bar" className={cls} style={{ width: `${pct}%` }} />
      <p data-testid="label">{label}</p>
      <p data-testid="doubled" title={String(doubled)} className={big}>{doubled}</p>
      <p data-testid="rounded">{rounded}</p>
      <p data-testid="names">{names}</p>
      {open && <span data-testid="extra">open</span>}
      <i key={epoch} data-testid="keyed" style={{ opacity: n / 10 }} className={`k${epoch}`} />
    </div>
  );
}

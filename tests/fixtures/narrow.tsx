// Render-path reads inside pure expressions are tracked narrowly: the
// component re-renders only when the expression's value changes, not on
// every change of the state it reads. Also: useMemo becomes a computed, and a
// prop to a compiled child is passed as a signal.
import { memo, useMemo, useState } from 'react';
import { track } from 'test-utils';

// memo: with signals as props, nothing the parent passes ever changes.
const Badge = memo(function Badge({ count, tone }: { count: number; tone: string }) {
  track('Badge');
  return <b className={tone}>{count}</b>;
});

export function App() {
  track('App');
  const [n, setN] = useState(0);
  const [m, setM] = useState(1);
  const doubled = n * 2;
  const tripled = useMemo(() => m * 3, [m]);
  const parity = n % 2 ? 'odd' : 'even';
  return (
    <div>
      <button data-testid="n" onClick={() => setN(n + 1)}>n</button>
      <button data-testid="m" onClick={() => setM((x) => x + 1)}>m</button>
      {n % 2 ? <span>odd</span> : <em>even</em>}
      {doubled > 6 ? <p>big {doubled}</p> : <p>{doubled}</p>}
      <p data-parity={parity}>{tripled}</p>
      {m > 3 && <strong>m is past three</strong>}
      <Badge count={n} tone={tripled > 9 ? 'hot' : 'cold'} />
    </div>
  );
}

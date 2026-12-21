// Bound expressions that also capture props: a parent re-render with a new
// prop must be reflected, and later signal updates must use the new prop.
import { useState } from 'react';
import { track } from 'test-utils';

function Badge({ prefix, tone }: { prefix: string; tone: 'a' | 'b' }) {
  track('Badge');
  const [n, setN] = useState(0);
  const pick = tone === 'a';
  return (
    <span
      data-testid="badge"
      className={pick ? `${prefix}-${n}` : `${prefix}`}
      title={prefix + n}
      onClick={() => setN(n + 1)}
    >
      {prefix}: {n} / {n + prefix.length}
    </span>
  );
}

export function App() {
  track('App');
  const [prefix, setPrefix] = useState('x');
  const [tone, setTone] = useState<'a' | 'b'>('a');
  return (
    <div>
      <button data-testid="prefix" onClick={() => setPrefix(prefix + 'y')}>prefix</button>
      <button data-testid="tone" onClick={() => setTone(tone === 'a' ? 'b' : 'a')}>tone</button>
      <Badge prefix={prefix} tone={tone} />
    </div>
  );
}

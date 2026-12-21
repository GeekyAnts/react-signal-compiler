// Text holes holding null, booleans, numbers, strings and elements.
import { useState, type ReactNode } from 'react';
import { track } from 'test-utils';

const VALUES: ReactNode[] = [null, 'hello', 0, false, 42, true, <b>bold</b>, undefined, ''];

export function App() {
  track('App');
  const [i, setI] = useState(0);
  const [v, setV] = useState<ReactNode>(VALUES[0]);
  return (
    <div>
      <button data-testid="next" onClick={() => { setI(i + 1); setV(VALUES[(i + 1) % VALUES.length]); }}>next</button>
      <p data-testid="p">[{v}]</p>
      <p>{v}</p>
      <p>a{v}b{v}c</p>
    </div>
  );
}

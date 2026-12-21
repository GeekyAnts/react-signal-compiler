// Each of a-f deopts for a different rule and must behave as plain React:
// a bare value chooses elements (R11), a bare alias read where nothing binds
// (R5), an effect dependency (R7), one of several children of a component
// (R10), a key (R14), a useCallback dependency (R8). effectLog is only read
// in a text hole, so it stays fine-grained even though an effect writes it.
import { useCallback, useEffect, useState } from 'react';
import { track } from 'test-utils';

function Child({ children }: { children: React.ReactNode }) {
  return <i>{children}</i>;
}

export function App() {
  track('App');
  const [a, setA] = useState(0); // condition (R11)
  const [b, setB] = useState(0); // alias read where nothing binds (R5)
  const [c, setC] = useState(0); // effect dep (R7)
  const [d, setD] = useState(0); // one of several children of a component (R10)
  const [e, setE] = useState(0); // key (R14)
  const [f, setF] = useState(0); // useCallback (R8)
  const [effectLog, setEffectLog] = useState('');
  const copy = b;
  useEffect(() => {
    if (c > 0) setEffectLog((l) => l + c);
  }, [c]);
  const tripled = useCallback(() => f * 3, [f]);
  return (
    <div>
      <button data-testid="all" onClick={() => { setA(a + 1); setB(b + 1); setC(c + 1); setD(d + 1); setE(e + 1); setF(f + 1); }}>all</button>
      {a ? <span>{'some'}</span> : <em>none</em>}
      <input value={copy} readOnly />
      <p>{effectLog}</p>
      <Child>{d} items</Child>
      <p key={e}>{tripled()}</p>
    </div>
  );
}

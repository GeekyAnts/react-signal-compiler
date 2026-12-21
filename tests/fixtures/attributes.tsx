// R2 across attribute kinds: known, boolean, booleanish, aria/data, URL, numeric.
import { useState } from 'react';
import { track } from 'test-utils';

export function App() {
  track('App');
  const [on, setOn] = useState(false);
  const [n, setN] = useState(0);
  return (
    <section>
      <button data-testid="toggle" onClick={() => setOn(!on)}>toggle</button>
      <button data-testid="inc" onClick={() => setN(n + 1)}>inc</button>
      <div
        data-testid="target"
        id={on ? 'on' : undefined}
        // @ts-expect-error React accepts null; the test checks it removes the attribute
        className={on ? 'a b' : null}
        hidden={!on}
        tabIndex={on ? 0 : -1}
        aria-pressed={on}
        aria-label={on ? 'enabled' : 'disabled'}
        data-count={n}
        data-flag={on}
        draggable={on}
        dir={n % 2 ? 'rtl' : 'ltr'}
        role={n > 1 ? 'note' : undefined}
      />
      <a data-testid="link" href={on ? `/page/${n}` : ''} download={on}>link</a>
      <img data-testid="img" alt="" src={n > 0 ? `/img/${n}.png` : undefined} width={n * 10} />
      <button data-testid="btn" disabled={n % 3 === 0}>disabled sometimes</button>
      <details data-testid="details" open={on}><summary>s</summary>body</details>
      <ol data-testid="ol" start={n} />
      <svg data-testid="svg" viewBox={`0 0 ${10 + n} 10`}>
        <circle r={n + 1} strokeWidth={n} fill={on ? 'red' : 'blue'} />
      </svg>
      <label htmlFor={on ? 'x' : 'y'}>label</label>
    </section>
  );
}

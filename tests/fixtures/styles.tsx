// R3: per-property style bindings with React's unit rules.
import { useState } from 'react';
import { track } from 'test-utils';

export function App() {
  track('App');
  const [w, setW] = useState(10);
  const [show, setShow] = useState(true);
  return (
    <div>
      <button data-testid="grow" onClick={() => setW(w + 15)}>grow</button>
      <button data-testid="toggle" onClick={() => setShow(!show)}>toggle</button>
      <div
        data-testid="box"
        style={{
          width: w,
          height: '20px',
          opacity: show ? 1 : 0.25,
          zIndex: w,
          lineHeight: w / 10,
          float: show ? 'left' : undefined,
          '--size': `${w}px`,
          marginTop: show ? null : 4,
          display: show ? undefined : 'inline-block',
          flexGrow: 0,
        } as React.CSSProperties}
      >
        {w}
      </div>
    </div>
  );
}

// Signals across component boundaries (§9.1): a compiled child binds the
// props it accepts; a grandchild receives the same signal through it; a
// `props.x` component and one with a default value; and an uncompiled
// third-party component, which gets plain values (its parent re-renders).
import { useState } from 'react';
import { track } from 'test-utils';
import { Plain } from 'external';

function Meter({ value, max = 10, label }: { value: number; max?: number; label: string }) {
  track('Meter');
  return (
    <div className={value >= max ? 'meter full' : 'meter'} style={{ width: (value / max) * 100 }}>
      <Caption text={label} count={value} />
    </div>
  );
}

function Caption(props: { text: string; count: number }) {
  track('Caption');
  return <span title={props.text}>{props.text}: {props.count}</span>;
}

function Toolbar({ onReset, children }: { onReset: () => void; children: React.ReactNode }) {
  track('Toolbar');
  return (
    <nav>
      <b>{children}</b>
      <button data-testid="reset" onClick={() => onReset()}>reset</button>
    </nav>
  );
}

export function App() {
  track('App');
  const [n, setN] = useState(0);
  const [name, setName] = useState('load');
  const [other, setOther] = useState(0);
  return (
    <main>
      <button data-testid="inc" onClick={() => setN(n + 1)}>+</button>
      <button data-testid="rename" onClick={() => setName(name === 'load' ? 'level' : 'load')}>rename</button>
      <button data-testid="other" onClick={() => setOther(other + 1)}>other</button>
      <Meter value={n} label={name} />
      <Meter value={n * 2} max={20} label={`${name}×2`} />
      <Toolbar onReset={() => setN(0)}>{n > 5 ? 'many' : 'few'}</Toolbar>
      <Plain value={other} />
    </main>
  );
}

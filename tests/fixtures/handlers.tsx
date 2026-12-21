// Named handlers declared in the body, handlers calling handlers, and
// on* callbacks passed to components.
import { useState } from 'react';
import { track } from 'test-utils';

function Stepper({ onStep, label }: { onStep: (d: number) => void; label: string }) {
  return (
    <span>
      <button data-testid={`${label}-down`} onClick={() => onStep(-1)}>-</button>
      <button data-testid={`${label}-up`} onClick={() => onStep(1)}>+</button>
    </span>
  );
}

export function App() {
  track('App');
  const [value, setValue] = useState(5);
  const [history, setHistory] = useState('');
  function clamp(v: number) {
    return Math.max(0, Math.min(10, v));
  }
  const record = (v: number) => setHistory(history + v + ',');
  const step = (d: number) => {
    const next = clamp(value + d);
    setValue(next);
    record(next);
  };
  const handleReset = () => {
    setValue(5);
  };
  return (
    <div>
      <Stepper label="s" onStep={step} />
      <Stepper label="t" onStep={(d) => setValue(clamp(value + d * 2))} />
      <button data-testid="reset" onClick={handleReset}>reset</button>
      <output data-testid="value" className={value === 10 ? 'max' : value === 0 ? 'min' : ''}>{value}</output>
      <small data-testid="history">{history}</small>
    </div>
  );
}

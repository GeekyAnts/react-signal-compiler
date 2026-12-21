// R1 text, R2 attribute, R4 inline expression, R6 handler snapshot reads.
import { useState } from 'react';
import { track } from 'test-utils';

export function App() {
  track('App');
  const [count, setCount] = useState(0);
  return (
    <div>
      <button
        data-testid="inc"
        className={count > 2 ? 'hot' : 'cold'}
        title={`clicked ${count} times`}
        onClick={() => setCount(count + 1)}
      >
        {count} × 2 = {count * 2}
      </button>
      {/* Two value sets from the same snapshot: +1, like React. */}
      <button data-testid="twice-value" onClick={() => { setCount(count + 1); setCount(count + 1); }}>twice (value)</button>
      {/* Two updaters: +2, like React. */}
      <button data-testid="twice-updater" onClick={() => { setCount(c => c + 1); setCount(c => c + 1); }}>twice (updater)</button>
      <button data-testid="reset" onClick={() => setCount(0)}>reset</button>
    </div>
  );
}

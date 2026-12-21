// Updates from timers and promises flush in a microtask, outside handlers.
// The test drives the timer through `external` so every variant ticks alike.
import { useEffect, useState } from 'react';
import { track } from 'test-utils';

export const external: { tick?: () => void } = {};

export function App() {
  track('App');
  const [ticks, setTicks] = useState(0);
  const [status, setStatus] = useState('idle');
  useEffect(() => {
    external.tick = () => setTimeout(() => setTicks((t) => t + 1), 0);
  }, []);
  return (
    <div>
      <p data-testid="ticks" className={ticks % 2 ? 'odd' : 'even'}>{ticks > 3 ? 'many' : 'few'} ({ticks})</p>
      <button
        data-testid="load"
        onClick={() => {
          setStatus('loading');
          Promise.resolve().then(() => setStatus('done'));
        }}
      >
        {status}
      </button>
    </div>
  );
}

// One element object rendered in two places: the binding ref attaches twice.
import { useState } from 'react';
import { track } from 'test-utils';

export function App() {
  track('App');
  const [on, setOn] = useState(false);
  const badge = <span className={on ? 'on' : 'off'}>badge</span>;
  return (
    <div>
      <button data-testid="toggle" onClick={() => setOn(!on)}>toggle</button>
      {badge}
      {badge}
    </div>
  );
}

// Text holes inside callbacks: map callbacks and render props still bind.
import { useState, type ReactNode } from 'react';
import { track } from 'test-utils';

function Panel({ render }: { render: () => ReactNode }) {
  track('Panel');
  return <div className="panel">{render()}</div>;
}

export function App() {
  track('App');
  const [count, setCount] = useState(1);
  const rows = ['a', 'b', 'c'];
  return (
    <div>
      <button data-testid="inc" onClick={() => setCount((c) => c + 1)}>inc</button>
      <ul>{rows.map((r) => <li key={r}>{r}:{count}</li>)}</ul>
      <Panel render={() => <b>{count}</b>} />
    </div>
  );
}

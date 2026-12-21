// Values used behind a condition: the compiler computes props and tracked
// values where its hooks go, before the condition. Evaluating them while the
// condition is false throws (user is null); that must stay invisible, and
// what renders when it is true must not change.
import { useState } from 'react';
import { track } from 'test-utils';
import { Plain } from 'external';

// Tracks its prop narrowly, so it does not accept a signal: the parent passes the value.
function Shout({ text }: { text: string }) {
  track('Shout');
  return <input value={text.toUpperCase()} readOnly />;
}

export function App() {
  track('App');
  // open guards every read of user; user is null whenever open is false.
  const [open, setOpen] = useState(false);
  const [user, setUser] = useState<{ name: string } | null>(null);
  const [n, setN] = useState(0);
  return (
    <div>
      <button data-testid="login" onClick={() => { setOpen(!open); setUser(open ? null : { name: ` ada ${n} ` }); }}>toggle</button>
      <button data-testid="inc" onClick={() => setN(n + 1)}>{n}</button>
      {open && <Shout text={user!.name} />}
      {open ? <Plain value={user!.name.length} /> : null}
      {open && <input value={user!.name.trim()} readOnly />}
      {open ? <b>{user!.name.length > 6 ? 'long' : 'short'}</b> : null}
    </div>
  );
}

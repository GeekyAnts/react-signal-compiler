// One large component (an admin page with ~400 elements) with a few small,
// frequently changing parts: a clock, a progress bar, a badge, a status class.
import { useEffect, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { rendered } from '../renders';
import type { Suite } from '../types';

const external: { tick?: (i: number) => void } = {};

const NAV = ['Overview', 'Orders', 'Customers', 'Products', 'Analytics', 'Billing', 'Settings', 'Team', 'Audit', 'Help'];
const METRICS = Array.from({ length: 12 }, (_, i) => ({ label: `Metric ${i + 1}`, value: (i + 1) * 1234, delta: (i % 5) - 2 }));
const ORDERS = Array.from({ length: 40 }, (_, i) => ({ id: 1000 + i, customer: `Customer ${i}`, total: (i * 37.5) % 900, status: ['paid', 'pending', 'refunded'][i % 3] }));

function Dashboard() {
  rendered();
  const [seconds, setSeconds] = useState(0);
  const [progress, setProgress] = useState(0);
  const [unread, setUnread] = useState(3);
  const [online, setOnline] = useState(true);
  useEffect(() => {
    external.tick = (i) => {
      setSeconds((s) => s + 1);
      setProgress((i * 7) % 100);
      if (i % 3 === 0) setUnread((u) => u + 1);
      if (i % 10 === 0) setOnline((o) => !o);
    };
  }, []);
  return (
    <div className="dashboard">
      <header className={online ? 'header online' : 'header offline'}>
        <h1>Acme Admin</h1>
        <span className="clock">{Math.floor(seconds / 60)}:{String(seconds % 60).padStart(2, '0')}</span>
        <span className="badge" data-count={unread} aria-label={`${unread} unread`}>{unread}</span>
        <div className="progress"><div className="bar" style={{ width: `${progress}%` }} /></div>
      </header>
      <nav>
        <ul>{NAV.map((n) => <li key={n}><a href={`#${n}`}>{n}</a></li>)}</ul>
      </nav>
      <main>
        <section className="metrics">
          {METRICS.map((m) => (
            <article key={m.label} className="card">
              <h3>{m.label}</h3>
              <p className="value">{m.value.toLocaleString('en-US')}</p>
              <p className={m.delta >= 0 ? 'delta up' : 'delta down'}>{m.delta >= 0 ? '+' : ''}{m.delta}%</p>
            </article>
          ))}
        </section>
        <table className="orders">
          <thead><tr><th>Order</th><th>Customer</th><th>Total</th><th>Status</th></tr></thead>
          <tbody>
            {ORDERS.map((o) => (
              <tr key={o.id}><td>#{o.id}</td><td>{o.customer}</td><td>${o.total.toFixed(2)}</td><td><span className={`pill ${o.status}`}>{o.status}</span></td></tr>
            ))}
          </tbody>
        </table>
      </main>
      <footer>Connected: {online ? 'yes' : 'no'}</footer>
    </div>
  );
}

export const dashboard: Suite = {
  name: 'dashboard',
  title: 'Large component, small dynamic parts',
  description: 'An admin page of ~400 elements in one component; each update changes a clock, a progress bar and sometimes a badge and a class.',
  bound: true,
  mount(container) {
    const root = createRoot(container);
    root.render(<Dashboard />);
    return {
      update: (i) => external.tick?.(i),
      unmount: () => root.unmount(),
    };
  },
};

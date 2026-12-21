import { useEffect, useState } from 'react';
import { rendered } from './track';

export const driver: { step?: (i: number) => void } = {};

const NAV = ['Overview', 'Orders', 'Customers', 'Products', 'Billing', 'Settings'];
const CARDS = [
  ['Revenue', '$48,210', '+4.1%'],
  ['Orders', '1,284', '+2.3%'],
  ['Refunds', '31', '-0.4%'],
  ['Visitors', '22,907', '+9.8%'],
  ['Conversion', '3.2%', '+0.2%'],
  ['Avg. order', '$37.55', '+1.0%'],
];
const ORDERS = Array.from({ length: 14 }, (_, i) => ({ id: 2041 + i, who: `Customer ${i + 1}`, total: ((i * 41.3) % 300) + 20, status: ['Paid', 'Pending', 'Refunded'][i % 3] }));

export function App() {
  rendered('Dashboard');
  const [seconds, setSeconds] = useState(0);
  const [progress, setProgress] = useState(12);
  const [unread, setUnread] = useState(3);
  const [online, setOnline] = useState(true);
  useEffect(() => {
    driver.step = (i) => {
      setSeconds((s) => s + 1);
      setProgress((p) => (p + 3) % 100);
      if (i % 4 === 0) setUnread((u) => u + 1);
      if (i % 25 === 0) setOnline((o) => !o);
    };
  }, []);
  return (
    <div className="demo-dash">
      <header>
        <strong>Acme admin</strong>
        <span className={online ? 'status on' : 'status off'}>{online ? 'Live' : 'Reconnecting'}</span>
        <span className="clock">
          {Math.floor(seconds / 60)}:{String(seconds % 60).padStart(2, '0')}
        </span>
        <button className="bell" onClick={() => setUnread(0)} aria-label={`${unread} unread`}>
          Inbox {unread}
        </button>
      </header>
      <div className="bar">
        <div style={{ width: `${progress}%` }} />
      </div>
      <nav>
        {NAV.map((n) => (
          <a key={n} href="#playground">{n}</a>
        ))}
      </nav>
      <section className="cards">
        {CARDS.map(([label, value, delta]) => (
          <article key={label}>
            <h4>{label}</h4>
            <p>{value}</p>
            <small className={delta!.startsWith('-') ? 'neg' : 'pos'}>{delta}</small>
          </article>
        ))}
      </section>
      <table>
        <tbody>
          {ORDERS.map((o) => (
            <tr key={o.id}>
              <td>#{o.id}</td>
              <td>{o.who}</td>
              <td>${o.total.toFixed(2)}</td>
              <td>{o.status}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

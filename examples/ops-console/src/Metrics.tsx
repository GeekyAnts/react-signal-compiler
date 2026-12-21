// Each metric owns its value and subscribes to a simulated stream: with the
// signal compiler, updates write the number, class and bar width directly.
import { useEffect, useState } from 'react';
import { rendered } from './renders';

function Metric({ label, unit, base, spread, limit }: { label: string; unit: string; base: number; spread: number; limit: number }) {
  rendered();
  const [value, setValue] = useState(base);
  const [peak, setPeak] = useState(base);
  useEffect(() => {
    const id = setInterval(() => {
      const next = Math.max(0, base + (Math.random() - 0.5) * spread);
      setValue(next);
      setPeak((p) => Math.max(p, next));
    }, 50);
    return () => clearInterval(id);
  }, [base, spread]);
  const ratio = Math.min(1, value / limit);
  const alert = value > limit * 0.9;
  return (
    <div className={alert ? 'metric alert' : 'metric'}>
      <span>{label}</span>
      <b>
        {value.toFixed(1)} {unit}
      </b>
      <small>peak {peak.toFixed(1)}</small>
      <div className="spark">
        <div style={{ width: `${ratio * 100}%` }} />
      </div>
    </div>
  );
}

export function Metrics() {
  rendered();
  return (
    <section>
      <h2>Live metrics (20 updates/s each)</h2>
      <div className="metrics">
        <Metric label="CPU" unit="%" base={55} spread={60} limit={100} />
        <Metric label="Memory" unit="GB" base={11} spread={4} limit={16} />
        <Metric label="p95 latency" unit="ms" base={180} spread={160} limit={300} />
        <Metric label="Requests" unit="/s" base={1200} spread={500} limit={1600} />
      </div>
    </section>
  );
}

// A growing list with a filter: the list drives the structure, so the signal
// compiler leaves it to React. The pause flag and counter are bound.
import { useEffect, useState } from 'react';
import { rendered } from './renders';

type Line = { id: number; level: 'info' | 'warn' | 'error'; text: string };
const LEVELS: Line['level'][] = ['info', 'info', 'info', 'warn', 'error'];

export function Logs() {
  rendered();
  const [lines, setLines] = useState<Line[]>([]);
  const [filter, setFilter] = useState<'all' | Line['level']>('all');
  const [paused, setPaused] = useState(false);
  const [dropped, setDropped] = useState(0);
  useEffect(() => {
    let id = 0;
    const timer = setInterval(() => {
      if (paused) {
        setDropped((d) => d + 1);
        return;
      }
      const level = LEVELS[Math.floor(Math.random() * LEVELS.length)]!;
      setLines((ls) => [...ls.slice(-199), { id: id++, level, text: `${level} request ${Math.floor(Math.random() * 1e6)} handled` }]);
    }, 300);
    return () => clearInterval(timer);
  }, [paused]);
  const shown = lines.filter((l) => filter === 'all' || l.level === filter);
  return (
    <section>
      <h2>Logs</h2>
      <p>
        <select value={filter} onChange={(e) => setFilter(e.target.value as typeof filter)}>
          <option value="all">All</option>
          <option value="info">Info</option>
          <option value="warn">Warn</option>
          <option value="error">Error</option>
        </select>{' '}
        <button onClick={() => setPaused(!paused)} aria-pressed={paused}>
          {paused ? 'Resume' : 'Pause'}
        </button>{' '}
        <span className="renders">dropped while paused: {dropped}</span>
      </p>
      <div className="log">
        {shown.map((l) => (
          <div key={l.id} className={l.level}>
            {l.text}
          </div>
        ))}
      </div>
    </section>
  );
}

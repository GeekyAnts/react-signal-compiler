import { useEffect, useState } from 'react';
import { rendered } from './track';

const ROWS = 24;
const SYMBOLS = ['ACME', 'BOLT', 'CRUX', 'DYNE', 'EMBR', 'FLUX', 'GRID', 'HALO', 'IONX', 'JADE', 'KITE', 'LUMA', 'MESA', 'NOVA', 'ORBT', 'PIKE', 'QUIL', 'RIFT', 'SAGE', 'TERA', 'UMBR', 'VOLT', 'WISP', 'XENO'];
const COLS = ['Bid', 'Ask', 'Last', 'Vol'];

class Feed {
  private listeners = new Map<number, (v: number, d: number) => void>();
  values = Array.from({ length: ROWS * COLS.length }, (_, i) => 100 + ((i * 37) % 50));
  private seed = 7;
  private rand() {
    this.seed = (this.seed * 16807) % 2147483647;
    return this.seed / 2147483647;
  }
  subscribe(id: number, fn: (v: number, d: number) => void) {
    this.listeners.set(id, fn);
    return () => this.listeners.delete(id);
  }
  tick() {
    for (let k = 0; k < this.values.length / 2; k++) {
      const id = Math.floor(this.rand() * this.values.length);
      const d = (this.rand() - 0.5) * 2;
      this.values[id]! += d;
      this.listeners.get(id)?.(this.values[id]!, d);
    }
  }
}

const feed = new Feed();
export const driver: { step?: (i: number) => void } = { step: () => feed.tick() };

function Cell({ id }: { id: number }) {
  rendered('Cell');
  const [value, setValue] = useState(feed.values[id]!);
  const [dir, setDir] = useState(0);
  useEffect(
    () =>
      feed.subscribe(id, (v, d) => {
        setValue(v);
        setDir(d);
      }),
    [id],
  );
  return <td className={dir > 0 ? 'up' : dir < 0 ? 'down' : ''}>{value.toFixed(2)}</td>;
}

function Row({ row }: { row: number }) {
  rendered('Row');
  return (
    <tr>
      <th>{SYMBOLS[row]}</th>
      {COLS.map((_, c) => (
        <Cell key={c} id={row * COLS.length + c} />
      ))}
    </tr>
  );
}

export function App() {
  rendered('Table');
  return (
    <table className="demo-ticker">
      <thead>
        <tr>
          <th>Symbol</th>
          {COLS.map((c) => (
            <th key={c}>{c}</th>
          ))}
        </tr>
      </thead>
      <tbody>
        {SYMBOLS.map((_, r) => (
          <Row key={r} row={r} />
        ))}
      </tbody>
    </table>
  );
}

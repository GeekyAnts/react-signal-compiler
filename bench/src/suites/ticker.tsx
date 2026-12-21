// 500 rows x 5 cells. Each cell owns its price and direction and subscribes to
// a feed. A tick changes half the cells, like a market data stream.
import { useEffect, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { rendered, rng } from '../renders';
import type { Suite } from '../types';

const ROWS = 500;
const COLS = 5;

class Feed {
  private listeners = new Map<number, (price: number, dir: number) => void>();
  private prices: number[] = [];
  private random = rng(42);
  constructor(size: number) {
    for (let i = 0; i < size; i++) this.prices.push(100 + this.random() * 50);
  }
  initial(id: number) {
    return this.prices[id]!;
  }
  subscribe(id: number, fn: (price: number, dir: number) => void) {
    this.listeners.set(id, fn);
    return () => this.listeners.delete(id);
  }
  tick() {
    const n = this.prices.length;
    for (let k = 0; k < n / 2; k++) {
      const id = Math.floor(this.random() * n);
      const delta = (this.random() - 0.5) * 2;
      this.prices[id]! += delta;
      this.listeners.get(id)?.(this.prices[id]!, delta > 0 ? 1 : -1);
    }
  }
}

function Cell({ feed, id }: { feed: Feed; id: number }) {
  rendered();
  const [price, setPrice] = useState(() => feed.initial(id));
  const [dir, setDir] = useState(0);
  useEffect(
    () =>
      feed.subscribe(id, (p, d) => {
        setPrice(p);
        setDir(d);
      }),
    [feed, id],
  );
  return <td className={dir > 0 ? 'up' : dir < 0 ? 'down' : ''}>{price.toFixed(2)}</td>;
}

function Row({ feed, row }: { feed: Feed; row: number }) {
  rendered();
  const cells = [];
  for (let c = 0; c < COLS; c++) cells.push(<Cell key={c} feed={feed} id={row * COLS + c} />);
  return (
    <tr>
      <th>SYM{row}</th>
      {cells}
    </tr>
  );
}

function Ticker({ feed }: { feed: Feed }) {
  rendered();
  const rows = [];
  for (let r = 0; r < ROWS; r++) rows.push(<Row key={r} feed={feed} row={r} />);
  return (
    <table className="ticker">
      <tbody>{rows}</tbody>
    </table>
  );
}

export const ticker: Suite = {
  name: 'ticker',
  title: 'Ticker table',
  description: '500 rows × 5 cells; each tick changes half the cells (price text and up/down class).',
  bound: true,
  mount(container) {
    const feed = new Feed(ROWS * COLS);
    const root = createRoot(container);
    root.render(<Ticker feed={feed} />);
    return {
      update: () => feed.tick(),
      unmount: () => root.unmount(),
    };
  },
};

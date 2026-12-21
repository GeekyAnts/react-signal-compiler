// The ticker written by hand against the DOM: the floor for the same updates.
import { rng } from '../renders';
import type { Suite } from '../types';

const ROWS = 500;
const COLS = 5;

export const tickerVanilla: Suite = {
  name: 'ticker-vanilla',
  title: 'Ticker table, hand-written DOM (floor)',
  description: 'The same ticker updates applied directly to the DOM with no framework, as a lower bound.',
  bound: false,
  mount(container) {
    const random = rng(42);
    const n = ROWS * COLS;
    const prices: number[] = [];
    for (let i = 0; i < n; i++) prices.push(100 + random() * 50);
    const table = document.createElement('table');
    table.className = 'ticker';
    const tbody = document.createElement('tbody');
    const cells: HTMLTableCellElement[] = [];
    for (let r = 0; r < ROWS; r++) {
      const tr = document.createElement('tr');
      const th = document.createElement('th');
      th.textContent = `SYM${r}`;
      tr.appendChild(th);
      for (let c = 0; c < COLS; c++) {
        const td = document.createElement('td');
        td.textContent = prices[r * COLS + c]!.toFixed(2);
        tr.appendChild(td);
        cells.push(td);
      }
      tbody.appendChild(tr);
    }
    table.appendChild(tbody);
    container.appendChild(table);
    return {
      update() {
        for (let k = 0; k < n / 2; k++) {
          const id = Math.floor(random() * n);
          const delta = (random() - 0.5) * 2;
          prices[id]! += delta;
          const td = cells[id]!;
          const cls = delta > 0 ? 'up' : 'down';
          if (td.className !== cls) td.className = cls;
          td.firstChild!.nodeValue = prices[id]!.toFixed(2);
        }
      },
      unmount() {
        table.remove();
      },
    };
  },
};

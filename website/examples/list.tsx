import { memo, useEffect, useState } from 'react';
import { rendered } from './track';

export const driver: { step?: (i: number) => void } = {};

type Row = { id: number; label: string };
const WORDS = ['amber', 'brisk', 'cobalt', 'dusky', 'eager', 'fern', 'gilded', 'hollow'];
const rowsFrom = (start: number, n: number): Row[] => Array.from({ length: n }, (_, i) => ({ id: start + i, label: `${WORDS[i % 8]} row` }));
// The first rows are 1–200, made in a pure initializer (React may call it more than once); Replace takes the next ids.
let nextId = 201;

const RowView = memo(function RowView({ row, selected, onSelect }: { row: Row; selected: boolean; onSelect: (id: number) => void }) {
  rendered('Row');
  return (
    <tr className={selected ? 'sel' : ''} onClick={() => onSelect(row.id)}>
      <td>{row.id}</td>
      <td>{row.label}</td>
    </tr>
  );
});

export function App() {
  rendered('List');
  const [rows, setRows] = useState<Row[]>(() => rowsFrom(1, 200));
  const [selected, setSelected] = useState(0);
  useEffect(() => {
    driver.step = (i) => {
      if (i % 2) setRows((r) => r.map((x, k) => (k % 10 === 0 ? { ...x, label: x.label + '!' } : x)));
      else setSelected((s) => s + 3);
    };
  }, []);
  return (
    <div className="demo-list">
      <div className="row">
        <button
          onClick={() => {
            setRows(rowsFrom(nextId, 200));
            nextId += 200;
          }}
        >
          Replace 200
        </button>
        <button onClick={() => setRows(rows.slice().reverse())}>Reverse</button>
      </div>
      <table>
        <tbody>
          {rows.map((r) => (
            <RowView key={r.id} row={r} selected={r.id === selected} onSelect={setSelected} />
          ))}
        </tbody>
      </table>
    </div>
  );
}

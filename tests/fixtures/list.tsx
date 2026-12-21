// js-framework-benchmark operations on a keyed list of memoized rows. The
// list becomes $For: an item change reaches only its row's bindings, select
// reaches two rows' class bindings, and only adding, removing or moving rows
// goes through React. Neither App nor Row re-renders after a row mounts.
import { memo, useState } from 'react';
import { track } from 'test-utils';

type Item = { id: number; label: string };
const WORDS = ['red', 'green', 'blue', 'fast', 'slow', 'tall', 'round', 'quiet'];
let nextId = 1;
const build = (n: number): Item[] =>
  Array.from({ length: n }, () => {
    const id = nextId++;
    return { id, label: `${WORDS[id % WORDS.length]} ${WORDS[(id * 3) % WORDS.length]}` };
  });

const Row = memo(function Row({ item, selected, onSelect, onRemove }: { item: Item; selected: boolean; onSelect: (id: number) => void; onRemove: (id: number) => void }) {
  track('Row');
  return (
    <tr className={selected ? 'danger' : ''}>
      <td className="id">{item.id}</td>
      <td>
        <a data-testid={`select-${item.id}`} onClick={() => onSelect(item.id)}>{item.label}</a>
      </td>
      <td>
        <a data-testid={`remove-${item.id}`} onClick={() => onRemove(item.id)}>×</a>
      </td>
    </tr>
  );
});

export function App() {
  track('App');
  const [items, setItems] = useState<Item[]>([]);
  const [selected, setSelected] = useState(0);
  return (
    <div>
      <button data-testid="create" onClick={() => setItems(build(8))}>create</button>
      <button data-testid="append" onClick={() => setItems([...items, ...build(3)])}>append</button>
      <button data-testid="update" onClick={() => setItems(items.map((x, i) => (i % 3 === 0 ? { ...x, label: x.label + ' !' } : x)))}>update</button>
      <button data-testid="swap" onClick={() => {
        if (items.length < 7) return;
        const next = items.slice();
        const a = next[1]!;
        next[1] = next[6]!;
        next[6] = a;
        setItems(next);
      }}>swap</button>
      <button data-testid="reverse" onClick={() => setItems(items.slice().reverse())}>reverse</button>
      <button data-testid="clear" onClick={() => setItems([])}>clear</button>
      <p>{items.length} rows, selected {selected || 'none'}</p>
      <table>
        <tbody>
          {items.map((item) => (
            <Row key={item.id} item={item} selected={item.id === selected} onSelect={setSelected} onRemove={(id) => setItems(items.filter((x) => x.id !== id))} />
          ))}
        </tbody>
      </table>
    </div>
  );
}

// Lists inside lists. Groups become rows of $For; each group's items become
// rows of an inner $For whose array is a computed of the group and the query.
// The query reaches an input's value, so it stays React state and is passed
// to the rows as a plain value; the selection goes through a keyed selector.
import { useState } from 'react';
import { track } from 'test-utils';

type Item = { id: number; name: string };
type Group = { id: string; items: Item[] };

const DATA: Group[] = [
  { id: 'fruit', items: [{ id: 1, name: 'apple' }, { id: 2, name: 'pear' }, { id: 3, name: 'plum' }] },
  { id: 'veg', items: [{ id: 4, name: 'leek' }, { id: 5, name: 'pea' }] },
  { id: 'nuts', items: [{ id: 6, name: 'pecan' }] },
];

export function App() {
  track('App');
  const [groups, setGroups] = useState(DATA);
  const [selected, setSelected] = useState(0);
  const [query, setQuery] = useState('');
  const [nextId, setNextId] = useState(7);
  return (
    <div>
      <input data-testid="q" value={query} onChange={(e) => setQuery(e.target.value)} />
      <button data-testid="reverse" onClick={() => setGroups(groups.slice().reverse())}>reverse</button>
      <button data-testid="rename" onClick={() => setGroups(groups.map((g) => ({ ...g, items: g.items.map((i) => (i.id === 2 ? { ...i, name: i.name + '!' } : i)) })))}>rename</button>
      <button data-testid="add" onClick={() => { setGroups(groups.map((g, k) => (k === 0 ? { ...g, items: [...g.items, { id: nextId, name: `new ${nextId}` }] } : g))); setNextId(nextId + 1); }}>add</button>
      <button data-testid="drop" onClick={() => setGroups(groups.map((g) => ({ ...g, items: g.items.slice(1) })))}>drop</button>
      <p>selected {selected || 'none'}</p>
      <ul>
        {groups.map((g, gi) => (
          <li key={g.id} className={g.items.some((i) => i.id === selected) ? 'group has-sel' : 'group'}>
            <h4>{gi + 1}. {g.id} ({g.items.length})</h4>
            <ul>
              {g.items.filter((i) => i.name.includes(query)).map((item) => (
                <li key={item.id} data-testid={`item-${item.id}`} className={item.id === selected ? 'sel' : ''} onClick={() => setSelected(item.id)}>
                  {item.name}
                </li>
              ))}
            </ul>
          </li>
        ))}
      </ul>
    </div>
  );
}

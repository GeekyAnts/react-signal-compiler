// js-framework-benchmark style keyed list of 1,000 memoized rows, one suite
// per operation. With the signal compiler the list becomes $For: an item
// change reaches only its row, select reaches two rows' class bindings, and
// only moving, adding or removing rows goes through React.
import { memo, useEffect, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { rendered, rng } from '../renders';
import type { Suite } from '../types';

type Item = { id: number; label: string };
const ADJ = ['pretty', 'large', 'big', 'small', 'tall', 'short', 'long', 'handsome', 'plain', 'quaint'];
const NOUN = ['table', 'chair', 'house', 'bbq', 'desk', 'car', 'pony', 'cookie', 'sandwich', 'burger'];

type Op = 'replace' | 'update' | 'select' | 'swap' | 'plain-parent';

const Row = memo(function Row({ item, selected, onSelect }: { item: Item; selected: boolean; onSelect: (id: number) => void }) {
  rendered();
  return (
    <tr className={selected ? 'danger' : ''}>
      <td className="id">{item.id}</td>
      <td><a onClick={() => onSelect(item.id)}>{item.label}</a></td>
    </tr>
  );
});

/** The mounted suite's operation and data (one suite is mounted at a time). */
const config = { op: 'update' as Op, initial: [] as Item[], build: (_n: number): Item[] => [], external: {} as { run?: (i: number) => void } };

function configure(op: Op): void {
  const random = rng(7);
  let nextId = 1;
  config.op = op;
  config.build = (n) =>
    Array.from({ length: n }, () => ({ id: nextId++, label: `${ADJ[Math.floor(random() * 10)]} ${NOUN[Math.floor(random() * 10)]}` }));
  config.initial = config.build(1000);
  config.external = {};
}

/** The same list with an uncompiled parent: compiled rows receive plain values. */
function PlainList() {
  'use no signals';
  rendered();
  const [items, setItems] = useState<Item[]>(config.initial);
  const [selected, setSelected] = useState(0);
  useEffect(() => {
    config.external.run = () => setItems((it) => it.map((x, k) => (k % 10 === 0 ? { ...x, label: x.label + ' !!!' } : x)));
  }, []);
  return (
    <table>
      <tbody>{items.map((item) => <Row key={item.id} item={item} selected={item.id === selected} onSelect={setSelected} />)}</tbody>
    </table>
  );
}

function List() {
  rendered();
  const [items, setItems] = useState<Item[]>(config.initial);
  const [selected, setSelected] = useState(0);
  useEffect(() => {
    const { op, build, initial } = config;
    config.external.run = (i) => {
      if (op === 'replace') setItems(build(1000));
      else if (op === 'update') setItems((it) => it.map((x, k) => (k % 10 === 0 ? { ...x, label: x.label + ' !!!' } : x)));
      else if (op === 'select') setSelected(initial[(i * 7) % initial.length]!.id);
      else
        setItems((it) => {
          const c = it.slice();
          const a = c[1]!;
          c[1] = c[998]!;
          c[998] = a;
          return c;
        });
    };
  }, []);
  return (
    <table>
      <tbody>{items.map((item) => <Row key={item.id} item={item} selected={item.id === selected} onSelect={setSelected} />)}</tbody>
    </table>
  );
}

const TITLES: Record<Op, [string, string]> = {
  replace: ['Keyed list: replace all 1,000 rows', 'Every row is new: creation cost, including the row components the compiler adds.'],
  update: ['Keyed list: update every 10th row', 'A new array where 100 of 1,000 items are new objects with a changed label.'],
  select: ['Keyed list: select a row', 'The selected id changes; two rows change class.'],
  swap: ['Keyed list: swap two rows', 'Rows 2 and 999 trade places; React moves them, nothing re-renders.'],
  'plain-parent': ['Keyed list: update, parent not compiled', "The update suite with the list component left to React ('use no signals'): compiled rows get plain values and re-render."],
};

function listSuite(op: Op): Suite {
  return {
    name: `list-${op}`,
    title: TITLES[op][0],
    description: TITLES[op][1],
    bound: true,
    mount(container) {
      configure(op);
      const root = createRoot(container);
      root.render(op === 'plain-parent' ? <PlainList /> : <List />);
      return { update: (i) => config.external.run?.(i), unmount: () => root.unmount() };
    },
  };
}

export const listReplace = listSuite('replace');
export const listUpdate = listSuite('update');
export const listSelect = listSuite('select');
export const listSwap = listSuite('swap');
export const listPlainParent = listSuite('plain-parent');

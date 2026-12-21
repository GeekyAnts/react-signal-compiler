// Appendix A.2: query is render-tracked (filter + early return + input value),
// focused is fine-grained (className and style only).
import { useState } from 'react';
import { track } from 'test-utils';

const ITEMS = [{ name: 'apple' }, { name: 'banana' }, { name: 'cherry' }];

function Empty() {
  return <p>No results</p>;
}

function List({ items }: { items: { name: string }[] }) {
  return <ul>{items.map((i) => <li key={i.name}>{i.name}</li>)}</ul>;
}

export function Search({ items }: { items: { name: string }[] }) {
  track('Search');
  const [query, setQuery] = useState('');
  const [focused, setFocused] = useState(false);
  const results = items.filter((i) => i.name.includes(query));
  if (!results.length) return <Empty />;
  return (
    <div className={focused ? 'focus' : ''} style={{ outlineWidth: focused ? 2 : 0 }}>
      <input
        data-testid="q"
        value={query}
        onChange={(e) => setQuery(e.target.value)}
        onFocus={() => setFocused(true)}
        onBlur={() => setFocused(false)}
      />
      <List items={results} />
    </div>
  );
}

export function App() {
  return <Search items={ITEMS} />;
}

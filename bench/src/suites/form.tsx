// A 200-field form whose values live in one state object, with a live summary.
// With the signal compiler each field becomes a row component that binds its
// class and character count and re-renders only when its own value changes;
// the summary binds, so the form never re-renders.
import { useEffect, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { rendered } from '../renders';
import type { Suite } from '../types';

const FIELDS = Array.from({ length: 200 }, (_, i) => `field${i}`);
const external: { type?: (i: number) => void } = {};

function Form() {
  rendered();
  const [values, setValues] = useState<Record<string, string>>(() => Object.fromEntries(FIELDS.map((f) => [f, ''])));
  const [focused, setFocused] = useState('');
  useEffect(() => {
    external.type = (i) => {
      const f = FIELDS[i % 20]!;
      setValues((v) => ({ ...v, [f]: v[f] + 'x' }));
      setFocused(f);
    };
  }, []);
  const filled = FIELDS.filter((f) => values[f]).length;
  return (
    <form className={focused ? 'form editing' : 'form'}>
      <aside className="summary">
        <p>{filled} of {FIELDS.length} filled</p>
        <p>Editing: {focused || 'nothing'}</p>
      </aside>
      {FIELDS.map((f) => (
        <label key={f} className={values[f] ? 'filled' : ''}>
          {f}
          <input value={values[f]} onChange={(e) => setValues({ ...values, [f]: e.target.value })} />
          <small>{values[f]!.length} chars</small>
        </label>
      ))}
    </form>
  );
}

export const form: Suite = {
  name: 'form',
  title: '200-field form with a live summary',
  description: 'Typing into one field of a form whose values live in one object, with a live summary.',
  bound: true,
  mount(container) {
    const root = createRoot(container);
    root.render(<Form />);
    return { update: (i) => external.type?.(i), unmount: () => root.unmount() };
  },
};

import { useEffect, useState } from 'react';
import { rendered } from './track';

export const driver: { step?: (i: number) => void } = {};

const FIELDS = ['name', 'email', 'company', 'city', 'country', 'phone', 'website', 'notes'];

export function App() {
  rendered('Form');
  const [values, setValues] = useState<Record<string, string>>(() => Object.fromEntries(FIELDS.map((f) => [f, ''])));
  const [focused, setFocused] = useState('');
  useEffect(() => {
    driver.step = (i) => {
      const f = FIELDS[i % FIELDS.length]!;
      setValues((v) => ({ ...v, [f]: v[f]!.length > 12 ? '' : v[f] + 'abcdefghijklm'[v[f]!.length] }));
    };
  }, []);
  const filled = FIELDS.filter((f) => values[f]).length;
  return (
    <form className="demo-form" onSubmit={(e) => e.preventDefault()}>
      <p className={filled === FIELDS.length ? 'done' : ''}>
        {filled} of {FIELDS.length} filled · editing {focused || 'nothing'}
      </p>
      {FIELDS.map((f) => {
        rendered('Field');
        return (
          <label key={f} className={values[f] ? 'filled' : ''}>
            <span>{f}</span>
            <input value={values[f]} onFocus={() => setFocused(f)} onChange={(e) => setValues({ ...values, [f]: e.target.value })} />
            <small>{values[f]!.length}</small>
          </label>
        );
      })}
    </form>
  );
}

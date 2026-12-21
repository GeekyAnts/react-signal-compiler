// A form whose values live in one state object and whose fields come from a
// static list: each field is a row component that binds its label class and
// character count, and re-renders only when its own value changes. The
// summary binds too, so the form itself never re-renders while typing.
import { useState } from 'react';
import { track } from 'test-utils';

const FIELDS = ['name', 'email', 'city', 'zip'];

export function App() {
  track('App');
  const [values, setValues] = useState<Record<string, string>>({ name: '', email: '', city: '', zip: '' });
  const [focused, setFocused] = useState('');
  const filled = FIELDS.filter((f) => values[f]).length;
  return (
    <form className={focused ? 'form editing' : 'form'}>
      <p>{filled} of {FIELDS.length} filled</p>
      <p>Editing: {focused || 'nothing'}</p>
      {FIELDS.map((f) => {
        track('Field');
        return (
          <label key={f} className={values[f] ? 'filled' : ''}>
            {f}
            <input data-testid={f} value={values[f]} onFocus={() => setFocused(f)} onChange={(e) => setValues({ ...values, [f]: e.target.value })} />
            <small>{values[f]!.length} chars</small>
          </label>
        );
      })}
    </form>
  );
}

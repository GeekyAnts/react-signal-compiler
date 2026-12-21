import { useEffect, useState } from 'react';
import { rendered } from './track';

export const driver: { step?: (i: number) => void } = {};

type Todo = { id: number; title: string; done: boolean };

function Item({ todo, onToggle }: { todo: Todo; onToggle: (id: number) => void }) {
  rendered('Item');
  const [hover, setHover] = useState(false);
  return (
    <li className={hover ? 'hover' : ''} onMouseEnter={() => setHover(true)} onMouseLeave={() => setHover(false)}>
      <input type="checkbox" checked={todo.done} onChange={() => onToggle(todo.id)} />
      <span style={{ textDecoration: todo.done ? 'line-through' : 'none' }}>{todo.title}</span>
    </li>
  );
}

export function App() {
  rendered('Todos');
  const [todos, setTodos] = useState<Todo[]>([
    { id: 1, title: 'Read the spec', done: true },
    { id: 2, title: 'Compile a component', done: false },
    { id: 3, title: 'Compare render counts', done: false },
  ]);
  const [draft, setDraft] = useState('');
  const [saved, setSaved] = useState(0);
  useEffect(() => {
    driver.step = () => setSaved((s) => s + 1);
  }, []);
  const open = todos.filter((t) => !t.done).length;
  return (
    <div className="demo-todo">
      <form
        onSubmit={(e) => {
          e.preventDefault();
          if (!draft.trim()) return;
          setTodos([...todos, { id: Date.now(), title: draft.trim(), done: false }]);
          setDraft('');
        }}
      >
        <input value={draft} onChange={(e) => setDraft(e.target.value)} placeholder="Add a task" />
        <button type="submit">Add</button>
      </form>
      <ul>
        {todos.map((t) => (
          <Item key={t.id} todo={t} onToggle={(id) => setTodos(todos.map((x) => (x.id === id ? { ...x, done: !x.done } : x)))} />
        ))}
      </ul>
      <footer>
        {open} open · autosaved {saved} times
      </footer>
    </div>
  );
}

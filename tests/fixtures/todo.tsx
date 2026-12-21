// A small but complete app: list state is render-tracked (it drives the
// structure), while selection, hover and the draft length are fine-grained.
import { useState } from 'react';
import { track } from 'test-utils';

type Todo = { id: number; title: string; done: boolean };

function TodoItem({ todo, onToggle, onRemove }: { todo: Todo; onToggle: (id: number) => void; onRemove: (id: number) => void }) {
  track('TodoItem');
  const [hover, setHover] = useState(false);
  return (
    <li
      className={hover ? 'hover' : ''}
      onMouseEnter={() => setHover(true)}
      onMouseLeave={() => setHover(false)}
      data-done={todo.done}
    >
      <input type="checkbox" checked={todo.done} onChange={() => onToggle(todo.id)} />
      <span style={{ textDecoration: todo.done ? 'line-through' : 'none', fontWeight: hover ? 700 : 400 }}>{todo.title}</span>
      <button data-testid={`remove-${todo.id}`} onClick={() => onRemove(todo.id)} aria-hidden={!hover}>×</button>
    </li>
  );
}

export function App() {
  track('App');
  const [todos, setTodos] = useState<Todo[]>([
    { id: 1, title: 'Write the spec', done: true },
    { id: 2, title: 'Build the compiler', done: false },
  ]);
  const [draft, setDraft] = useState('');
  const [filter, setFilter] = useState<'all' | 'open' | 'done'>('all');
  const [nextId, setNextId] = useState(3);
  const [flash, setFlash] = useState(false);
  const visible = todos.filter((t) => filter === 'all' || (filter === 'done') === t.done);
  const add = () => {
    if (!draft.trim()) {
      setFlash(true);
      return;
    }
    setTodos([...todos, { id: nextId, title: draft.trim(), done: false }]);
    setNextId(nextId + 1);
    setDraft('');
    setFlash(false);
  };
  return (
    <div className={flash ? 'app flash' : 'app'}>
      <form onSubmit={(e) => { e.preventDefault(); add(); }}>
        <input data-testid="draft" value={draft} onChange={(e) => setDraft(e.target.value)} />
        <button data-testid="add" type="submit">add</button>
      </form>
      <nav>
        {(['all', 'open', 'done'] as const).map((f) => (
          <button key={f} data-testid={`filter-${f}`} aria-current={filter === f} onClick={() => setFilter(f)}>{f}</button>
        ))}
      </nav>
      <ul>
        {visible.map((t) => (
          <TodoItem
            key={t.id}
            todo={t}
            onToggle={(id) => setTodos(todos.map((x) => (x.id === id ? { ...x, done: !x.done } : x)))}
            onRemove={(id) => setTodos(todos.filter((x) => x.id !== id))}
          />
        ))}
      </ul>
      <footer>{todos.filter((t) => !t.done).length} open</footer>
    </div>
  );
}

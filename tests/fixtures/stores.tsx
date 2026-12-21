// State the compiler leaves to React, next to useState it takes over: an
// external store read with useSyncExternalStore and passed down by context
// (how Redux, Zustand and Jotai connect to React), useReducer, and context.
import { createContext, useContext, useReducer, useState, useSyncExternalStore } from 'react';
import { track } from 'test-utils';

type State = { count: number; user: string };
type Action = { type: 'inc' } | { type: 'rename' };
type Store = { getState(): State; dispatch(action: Action): void; subscribe(listener: () => void): () => void };

function reducer(state: State, action: Action): State {
  if (action.type === 'inc') return { ...state, count: state.count + 1 };
  return { ...state, user: state.user === 'ada' ? 'grace' : 'ada' };
}

function createAppStore(): Store {
  let state: State = { count: 0, user: 'ada' };
  const listeners = new Set<() => void>();
  return {
    getState: () => state,
    dispatch(action) {
      state = reducer(state, action);
      for (const listener of listeners) listener();
    },
    subscribe(listener) {
      listeners.add(listener);
      return () => void listeners.delete(listener);
    },
  };
}

const StoreContext = createContext<Store | null>(null);
const Theme = createContext('light');

function useSelector<T>(select: (state: State) => T): T {
  const store = useContext(StoreContext)!;
  return useSyncExternalStore(store.subscribe, () => select(store.getState()), () => select(store.getState()));
}

function Counter() {
  track('Counter');
  const count = useSelector((s) => s.count);
  const user = useSelector((s) => s.user);
  const { dispatch } = useContext(StoreContext)!;
  const theme = useContext(Theme);
  const [open, setOpen] = useState(false);
  return (
    <section data-testid="panel" className={open ? `panel open ${theme}` : `panel ${theme}`}>
      <p data-testid="count">
        {user}: {count} {count > 2 ? '(busy)' : ''}
      </p>
      <button data-testid="inc" onClick={() => dispatch({ type: 'inc' })}>inc</button>
      <button data-testid="rename" onClick={() => dispatch({ type: 'rename' })}>rename</button>
      <button data-testid="open" onClick={() => setOpen(!open)}>{open ? 'close' : 'open'}</button>
    </section>
  );
}

function Steps() {
  track('Steps');
  const [steps, move] = useReducer((n: number, a: 'up' | 'down') => (a === 'up' ? n + 1 : n - 1), 0);
  const [label, setLabel] = useState('steps');
  return (
    <div>
      <span data-testid="steps">
        {label}: {steps}
      </span>
      <button data-testid="up" onClick={() => move('up')}>up</button>
      <button data-testid="down" onClick={() => move('down')}>down</button>
      <button data-testid="label" onClick={() => setLabel(label === 'steps' ? 'moves' : 'steps')}>label</button>
    </div>
  );
}

export function App() {
  track('App');
  const [store] = useState(createAppStore);
  const [theme, setTheme] = useState('light');
  return (
    <StoreContext.Provider value={store}>
      <Theme.Provider value={theme}>
        <button data-testid="theme" onClick={() => setTheme(theme === 'light' ? 'dark' : 'light')}>{theme}</button>
        <Counter />
        <Steps />
      </Theme.Provider>
    </StoreContext.Provider>
  );
}

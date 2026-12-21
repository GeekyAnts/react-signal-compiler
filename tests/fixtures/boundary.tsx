// A bound expression that throws on a later update: the error must reach the
// error boundary, as it does when React re-renders the component.
import { Component, useState, type ReactNode } from 'react';

class Boundary extends Component<{ children: ReactNode }, { error: string | null }> {
  state = { error: null as string | null };
  static getDerivedStateFromError(e: Error) {
    return { error: e.message };
  }
  render() {
    return this.state.error ? <p role="alert">caught: {this.state.error}</p> : this.props.children;
  }
}

function check(n: number): string {
  if (n === 3) throw new Error('three is not allowed');
  return n % 2 ? 'odd' : 'even';
}

function Counter() {
  const [n, setN] = useState(0);
  return (
    <button data-testid="inc" className={check(n)} onClick={() => setN(n + 1)}>
      {n}
    </button>
  );
}

export function App() {
  return (
    <Boundary>
      <Counter />
    </Boundary>
  );
}

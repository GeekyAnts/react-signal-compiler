import { useEffect, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { Metrics } from './Metrics';
import { Logs } from './Logs';
import { Board } from './Board';
import { Capacity } from './Capacity';
import { renders } from './renders';

function RenderCounter() {
  const [count, setCount] = useState(0);
  const [rate, setRate] = useState(0);
  useEffect(() => {
    let last = renders.count;
    const id = setInterval(() => {
      setCount(renders.count);
      setRate(renders.count - last);
      last = renders.count;
    }, 1000);
    return () => clearInterval(id);
  }, []);
  return (
    <span className="renders">
      {count} component renders · {rate}/s
    </span>
  );
}

function App() {
  return (
    <>
      <header className="app">
        <h1>Ops console</h1>
        <RenderCounter />
      </header>
      <main>
        <Metrics />
        <Board />
        <Capacity budget={9000} />
        <Logs />
      </main>
    </>
  );
}

createRoot(document.getElementById('root')!).render(<App />);

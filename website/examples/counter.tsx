import { useEffect, useState } from 'react';
import { rendered } from './track';

export const driver: { step?: (i: number) => void } = {};

export function App() {
  rendered('App');
  const [count, setCount] = useState(0);
  useEffect(() => {
    driver.step = () => setCount((c) => c + 1);
  }, []);
  return (
    <div className="demo-counter">
      <button className={count % 2 ? 'odd' : 'even'} onClick={() => setCount(count + 1)}>
        Clicked {count} times
      </button>
      <p>Doubled: {count * 2}</p>
      <div className="meter">
        <div className="fill" style={{ width: `${(count % 20) * 5}%` }} />
      </div>
    </div>
  );
}

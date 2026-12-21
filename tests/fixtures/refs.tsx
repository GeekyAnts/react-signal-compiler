// User refs merged with binding refs; elements that mount and unmount.
import { useCallback, useRef, useState } from 'react';
import { track } from 'test-utils';

export function App() {
  track('App');
  const [color, setColor] = useState('red');
  const [shown, setShown] = useState(true);
  const objectRef = useRef<HTMLDivElement>(null);
  const [log, setLog] = useState<string[]>([]);
  const callbackRef = useCallback((el: HTMLSpanElement | null) => {
    if (el) el.dataset.seen = 'yes';
  }, []);
  return (
    <div>
      <button data-testid="color" onClick={() => setColor(color === 'red' ? 'blue' : 'red')}>color</button>
      <button data-testid="shown" onClick={() => setShown(!shown)}>shown</button>
      <button data-testid="read" onClick={() => setLog([...log, objectRef.current ? objectRef.current.className : 'none'])}>read ref</button>
      <div data-testid="obj" ref={objectRef} className={color}>object ref</div>
      <span data-testid="cb" ref={callbackRef} title={color}>callback ref</span>
      {shown ? <p data-testid="cond" className={color}>conditional</p> : null}
      <ul>{log.map((l, i) => <li key={i}>{l}</li>)}</ul>
    </div>
  );
}

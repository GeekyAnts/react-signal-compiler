// The Sierpinski triangle demo, first shown for React Fiber's time slicing and
// later rebuilt by fine-grained frameworks such as Solid: 729 dots, a scale
// that changes every frame, every dot's number changing each second, and a
// hover state on every dot. Written as plain React.
import { useEffect, useState } from 'react';
import { rendered } from './track';

export const driver: { step?: (i: number) => void } = {};

/** Stop dividing at this size: 1000 → … → 15.6 is six levels, 3^6 = 729 dots. */
const TARGET = 25;
/** Milliseconds per animation step. */
const FRAME = 16;

function Dot({ x, y, size, text }: { x: number; y: number; size: number; text: number }) {
  rendered('Dot');
  const [hover, setHover] = useState(false);
  return (
    <div
      className={hover ? 'dot hover' : 'dot'}
      style={{ left: x, top: y, width: size, height: size, lineHeight: `${size}px`, borderRadius: size / 2 }}
      onMouseEnter={() => setHover(true)}
      onMouseLeave={() => setHover(false)}
    >
      {hover ? `*${text}*` : text}
    </div>
  );
}

function Triangle({ x, y, s, seconds }: { x: number; y: number; s: number; seconds: number }) {
  rendered('Triangle');
  if (s <= TARGET) return <Dot x={x - TARGET / 2} y={y - TARGET / 2} size={TARGET} text={seconds} />;
  const half = s / 2;
  return (
    <>
      <Triangle x={x} y={y - half / 2} s={half} seconds={seconds} />
      <Triangle x={x - half} y={y + half / 2} s={half} seconds={seconds} />
      <Triangle x={x + half} y={y + half / 2} s={half} seconds={seconds} />
    </>
  );
}

export function App() {
  rendered('Demo');
  const [elapsed, setElapsed] = useState(0);
  const [seconds, setSeconds] = useState(0);
  useEffect(() => {
    // One animation frame per step: the scale moves every step, the number every second.
    driver.step = (i) => {
      setElapsed(i * FRAME);
      setSeconds(Math.floor((i * FRAME) / 1000) % 10);
    };
  }, []);
  const t = (elapsed / 1000) % 10;
  const scale = 1 + (t > 5 ? 10 - t : t) / 10;
  return (
    <div className="demo-sierpinski">
      <div className="fit">
        <div className="triangle" style={{ transform: `scaleX(${scale / 2.1}) scaleY(0.7)` }}>
          <Triangle x={0} y={0} s={1000} seconds={seconds} />
        </div>
      </div>
    </div>
  );
}

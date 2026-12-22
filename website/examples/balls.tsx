// The balls test: hundreds or thousands of balls, every one moving diagonally
// across the stage on every animation frame. Written as plain React: the
// count and the frame are state, and each ball works out where it is from
// the frame. Positions are in % of the stage (cqw and cqh), so the stage can
// be any size.
import { useEffect, useMemo, useState } from 'react';

export const driver: { step?: (i: number) => void; setCount?: (n: number) => void } = {};

interface BallData {
  id: number;
  x: number;
  y: number;
  speed: number;
  hue: number;
}

/** A fixed pseudo-random number in [0, 1) for ball i: the same balls in every build. */
const noise = (i: number, k: number) => {
  const s = Math.sin(i * 12.9898 + k * 78.233) * 43758.5453;
  return s - Math.floor(s);
};

function makeBalls(count: number): BallData[] {
  return Array.from({ length: count }, (_, i) => ({
    id: i,
    x: noise(i, 1) * 100,
    y: noise(i, 2) * 100,
    speed: 0.08 + noise(i, 3) * 0.22,
    hue: Math.floor(noise(i, 4) * 360),
  }));
}

function Ball({ ball, frame }: { ball: BallData; frame: number }) {
  const x = (ball.x + frame * ball.speed) % 100;
  const y = (ball.y + frame * ball.speed) % 100;
  return <i className="ball" style={{ transform: `translate(${x}cqw, ${y}cqh)`, background: `hsl(${ball.hue} 85% 62%)` }} />;
}

export function App() {
  const [count, setCount] = useState(500);
  const [frame, setFrame] = useState(0);
  useEffect(() => {
    // One step per animation frame; the playground also changes the count.
    driver.step = (i) => setFrame(i);
    driver.setCount = (n) => setCount(n);
  }, []);
  const balls = useMemo(() => makeBalls(count), [count]);
  return (
    <div className="demo-balls">
      {balls.map((ball) => (
        <Ball key={ball.id} ball={ball} frame={frame} />
      ))}
    </div>
  );
}

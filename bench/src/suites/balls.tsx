// The balls test: 1,000 balls moving diagonally, every ball on every frame.
// Two ways to write it:
//   balls        each ball works out its position from a frame counter
//   balls-state  positions live in an array in state, replaced every frame
import { useEffect, useMemo, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { rendered } from '../renders';
import type { Suite } from '../types';

const COUNT = 1000;

interface BallData {
  id: number;
  x: number;
  y: number;
  speed: number;
  hue: number;
}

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

const CSS =
  '.demo-balls{position:relative;width:800px;height:450px;container-type:size;overflow:hidden}' +
  '.ball{position:absolute;left:0;top:0;width:8px;height:8px;border-radius:50%}';

function addStyle(): () => void {
  const style = document.createElement('style');
  style.textContent = CSS;
  document.head.appendChild(style);
  return () => style.remove();
}

// --- position from the frame -------------------------------------------------

const frameDriver: { step?: (i: number) => void } = {};

function Ball({ ball, frame }: { ball: BallData; frame: number }) {
  rendered();
  const x = (ball.x + frame * ball.speed) % 100;
  const y = (ball.y + frame * ball.speed) % 100;
  return <i className="ball" style={{ transform: `translate(${x}cqw, ${y}cqh)`, background: `hsl(${ball.hue} 85% 62%)` }} />;
}

function FrameBalls() {
  rendered();
  const [count] = useState(COUNT);
  const [frame, setFrame] = useState(0);
  useEffect(() => {
    frameDriver.step = (i) => setFrame(i);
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

// --- positions in state ------------------------------------------------------

const stateDriver: { step?: () => void } = {};

const move = (b: BallData): BallData => ({ ...b, x: (b.x + b.speed) % 100, y: (b.y + b.speed) % 100 });

function StateBall({ ball }: { ball: BallData }) {
  rendered();
  return <i className="ball" style={{ transform: `translate(${ball.x}cqw, ${ball.y}cqh)`, background: `hsl(${ball.hue} 85% 62%)` }} />;
}

function StateBalls() {
  rendered();
  const [balls, setBalls] = useState(() => makeBalls(COUNT));
  useEffect(() => {
    stateDriver.step = () => setBalls((bs) => bs.map(move));
  }, []);
  return (
    <div className="demo-balls">
      {balls.map((ball) => (
        <StateBall key={ball.id} ball={ball} />
      ))}
    </div>
  );
}

export const balls: Suite = {
  name: 'balls',
  title: 'Balls, position from the frame',
  description: '1,000 balls; each frame every ball computes its transform from a frame counter passed as a prop.',
  bound: true,
  mount(container) {
    const unstyle = addStyle();
    const root = createRoot(container);
    root.render(<FrameBalls />);
    return {
      update: (i) => frameDriver.step!(i + 1),
      unmount: () => {
        root.unmount();
        unstyle();
      },
    };
  },
};

export const ballsState: Suite = {
  name: 'balls-state',
  title: 'Balls, positions in state',
  description: '1,000 balls; each frame replaces an array of positions held in state.',
  bound: true,
  mount(container) {
    const unstyle = addStyle();
    const root = createRoot(container);
    root.render(<StateBalls />);
    return {
      update: () => stateDriver.step!(),
      unmount: () => {
        root.unmount();
        unstyle();
      },
    };
  },
};

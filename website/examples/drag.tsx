import { useEffect, useState } from 'react';
import { rendered } from './track';

export const driver: { step?: (i: number) => void } = {};

function Card({ index, label }: { index: number; label: string }) {
  rendered('Card');
  const [x, setX] = useState(16 + (index % 3) * 150);
  const [y, setY] = useState(16 + Math.floor(index / 3) * 90);
  const [dragging, setDragging] = useState(false);
  useEffect(() => {
    if (index !== 0) return;
    driver.step = (i) => {
      setX((v) => 16 + ((v - 16 + 7) % 300));
      setY(() => 16 + Math.round(60 + 50 * Math.sin(i / 8)));
    };
  }, [index]);
  return (
    <div
      className={dragging ? 'card dragging' : 'card'}
      style={{ transform: `translate(${x}px, ${y}px)` }}
      onPointerDown={(e) => {
        e.currentTarget.setPointerCapture(e.pointerId);
        setDragging(true);
      }}
      onPointerUp={() => setDragging(false)}
      onPointerMove={(e) => {
        if (!dragging) return;
        setX(x + e.movementX);
        setY(y + e.movementY);
      }}
    >
      <strong>{label}</strong>
      <span>
        {Math.round(x)}, {Math.round(y)}
      </span>
    </div>
  );
}

export function App() {
  rendered('Board');
  return (
    <div className="demo-drag">
      {['Drag me', 'Design review', 'Ship M1', 'Write docs', 'Benchmarks', 'Fix bugs'].map((label, i) => (
        <Card key={label} index={i} label={label} />
      ))}
    </div>
  );
}

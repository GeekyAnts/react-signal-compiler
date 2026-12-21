// Draggable tasks: position and drag state are local, so pointer moves write
// the transform and the coordinates without re-rendering.
import { useState } from 'react';
import { rendered } from './renders';

function Task({ title, x0, y0 }: { title: string; x0: number; y0: number }) {
  rendered();
  const [x, setX] = useState(x0);
  const [y, setY] = useState(y0);
  const [dragging, setDragging] = useState(false);
  return (
    <div
      className={dragging ? 'task dragging' : 'task'}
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
      {title}
      <small>
        {Math.round(x)}, {Math.round(y)}
      </small>
    </div>
  );
}

export function Board() {
  rendered();
  const tasks = ['Rotate keys', 'Upgrade DB', 'Fix alert noise', 'Review PRs', 'Capacity plan', 'Postmortem'];
  return (
    <section>
      <h2>Board (drag the tasks)</h2>
      <div className="board">
        {tasks.map((t, i) => (
          <Task key={t} title={t} x0={12 + (i % 3) * 135} y0={12 + Math.floor(i / 3) * 80} />
        ))}
      </div>
    </section>
  );
}

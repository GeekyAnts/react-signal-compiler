// 300 cards on a canvas. The dragged card owns its position; each pointer move
// updates it (transform) and its coordinates readout.
import { useState } from 'react';
import { createRoot } from 'react-dom/client';
import { rendered } from '../renders';
import type { Suite } from '../types';

const CARDS = 300;

function Card({ index }: { index: number }) {
  rendered();
  const [x, setX] = useState((index % 20) * 60);
  const [y, setY] = useState(Math.floor(index / 20) * 60);
  const [dragging, setDragging] = useState(false);
  return (
    <div
      className={dragging ? 'card dragging' : 'card'}
      data-index={index}
      style={{ transform: `translate(${x}px, ${y}px)`, zIndex: dragging ? 10 : 1 }}
      onPointerDown={() => setDragging(true)}
      onPointerUp={() => setDragging(false)}
      onPointerMove={(e) => {
        if (!dragging) return;
        setX(x + e.movementX);
        setY(y + e.movementY);
      }}
    >
      <h4>Card {index}</h4>
      <p>
        {x}, {y}
      </p>
      <ul>
        <li>Owner: team {index % 7}</li>
        <li>Priority: {['low', 'medium', 'high'][index % 3]}</li>
        <li>Estimate: {(index % 8) + 1}d</li>
      </ul>
    </div>
  );
}

function Canvas() {
  rendered();
  const cards = [];
  for (let i = 0; i < CARDS; i++) cards.push(<Card key={i} index={i} />);
  return <div className="canvas">{cards}</div>;
}

export const drag: Suite = {
  name: 'drag',
  title: 'Drag a card on a 300-card canvas',
  description: 'Each update is a pointer move on one dragged card: transform and coordinates change.',
  bound: true,
  mount(container) {
    const root = createRoot(container);
    root.render(<Canvas />);
    let card: HTMLElement | null = null;
    return {
      update(i) {
        if (!card) {
          card = container.querySelector('[data-index="150"]');
          card!.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true }));
          return;
        }
        card.dispatchEvent(new PointerEvent('pointermove', { bubbles: true, movementX: i % 2 ? 3 : -2, movementY: 1 } as PointerEventInit));
      },
      unmount: () => root.unmount(),
    };
  },
};

// A calculator made of derived consts. The sliders are uncontrolled inputs
// (defaultValue), so every value here binds and the component renders once.
import { useState } from 'react';
import { rendered } from './renders';

const PRICE_PER_NODE = 312;

export function Capacity({ budget }: { budget: number }) {
  rendered();
  const [nodes, setNodes] = useState(6);
  const [replicas, setReplicas] = useState(2);
  const [headroom, setHeadroom] = useState(20);
  const total = nodes * replicas;
  const withHeadroom = Math.ceil(total * (1 + headroom / 100));
  const cost = withHeadroom * PRICE_PER_NODE;
  const over = cost > budget;
  return (
    <section>
      <h2>Capacity planner</h2>
      <label>
        Nodes per region: {nodes}
        <input type="range" min={1} max={20} defaultValue={6} onChange={(e) => setNodes(Number(e.target.value))} />
      </label>
      <label>
        Replicas: {replicas}
        <input type="range" min={1} max={5} defaultValue={2} onChange={(e) => setReplicas(Number(e.target.value))} />
      </label>
      <label>
        Headroom: {headroom}%
        <input type="range" min={0} max={100} defaultValue={20} onChange={(e) => setHeadroom(Number(e.target.value))} />
      </label>
      <p>
        {withHeadroom} nodes in total ({total} before headroom)
      </p>
      <p className={over ? 'cost over' : 'cost'}>${cost.toLocaleString('en-US')} / month</p>
      <p>{over ? `Over the $${budget.toLocaleString('en-US')} budget` : 'Within budget'}</p>
    </section>
  );
}

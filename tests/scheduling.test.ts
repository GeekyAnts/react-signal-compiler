// @vitest-environment jsdom
/**
 * Outside act() and outside events, flushes go through React's scheduler so
 * bound DOM and React-rendered DOM commit together (README decision 5).
 */
import { afterAll, beforeAll, expect, it } from 'vitest';
import * as React from 'react';
import * as ReactDOMClient from 'react-dom/client';
import { load } from './helpers/differential.ts';

const source = (keepItemsInReact: boolean) => `
import { useEffect, useState } from 'react';
export const external = {};
export function App() {
  const [items, setItems] = useState([]);      // a keyed list: $For, or plain React
  const [status, setStatus] = useState('idle'); // bound
  ${keepItemsInReact ? 'useEffect(() => {}, [items]); // an effect dependency keeps items in React' : ''}
  useEffect(() => {
    external.update = (n) => {
      setStatus('items: ' + n);
      setItems(Array.from({ length: n }, (_, i) => i));
    };
  }, []);
  return (
    <div>
      <p className={status === 'idle' ? 'idle' : 'busy'}>{status}</p>
      <ul>{items.map((i) => <li key={i}>{i}</li>)}</ul>
    </div>
  );
}`;

let previous: unknown;
beforeAll(() => {
  previous = (globalThis as any).IS_REACT_ACT_ENVIRONMENT;
  (globalThis as any).IS_REACT_ACT_ENVIRONMENT = false;
});
afterAll(() => {
  (globalThis as any).IS_REACT_ACT_ENVIRONMENT = previous;
});

for (const keepItemsInReact of [true, false]) {
const label = keepItemsInReact ? 'React renders the list' : '$For re-renders from inside the flush';
it(`a mixed update from a timer commits bound and React DOM in the same task (${label})`, async () => {
  const { module, report } = load(source(keepItemsInReact), 'signals', 'sched.jsx');
  const statuses = Object.fromEntries(report.components[0].signals.map((s: any) => [s.name, s.status]));
  expect(statuses).toEqual({ items: keepItemsInReact ? 'render-tracked' : 'fine-grained', status: 'fine-grained' });

  const container = document.createElement('div');
  document.body.appendChild(container);
  const root = ReactDOMClient.createRoot(container);
  root.render(React.createElement(module.App));
  await new Promise((r) => setTimeout(r, 30));

  // Record what the DOM looks like at every mutation: the bound text and the
  // list must never be observed out of step with each other.
  // A message posted at the first mutation is delivered as the next task:
  // every later mutation must land before it (microtasks may differ; no paint
  // can happen between microtasks of one task).
  const states: string[] = [];
  let nextTaskStarted = false;
  let lateMutations = 0;
  const observer = new MutationObserver(() => {
    states.push(`${container.querySelector('p')!.textContent}|${container.querySelectorAll('li').length}`);
    if (nextTaskStarted) lateMutations++;
    if (states.length === 1) {
      const channel = new MessageChannel();
      channel.port1.onmessage = () => {
        nextTaskStarted = true;
        channel.port1.close();
      };
      channel.port2.postMessage(null);
    }
  });
  observer.observe(container, { subtree: true, childList: true, characterData: true, attributes: true });

  await new Promise<void>((resolve) =>
    setTimeout(() => {
      module.external.update(3);
      resolve();
    }, 0),
  );
  // Nothing has committed synchronously: both wait for the scheduler.
  expect(container.querySelector('p')!.textContent).toBe('idle');
  await new Promise((r) => setTimeout(r, 50));
  observer.disconnect();

  expect(container.querySelector('p')!.textContent).toBe('items: 3');
  expect(container.querySelector('p')!.className).toBe('busy');
  expect(container.querySelectorAll('li').length).toBe(3);
  expect(lateMutations).toBe(0);
  expect(states[states.length - 1]).toBe('items: 3|3');
  root.unmount();
});
}

import { ticker } from './suites/ticker';
import { tickerVanilla } from './suites/ticker-vanilla';
import { dashboard } from './suites/dashboard';
import { drag } from './suites/drag';
import { listReplace, listUpdate, listSelect, listSwap, listPlainParent } from './suites/list';
import { form } from './suites/form';
import { balls, ballsState } from './suites/balls';
import type { Suite, SuiteController } from './types';

declare const __VARIANT__: string;

export const suites: Suite[] = [ticker, tickerVanilla, dashboard, drag, listUpdate, listSelect, listSwap, listReplace, listPlainParent, form, balls, ballsState];

const frame = () => new Promise<void>((r) => requestAnimationFrame(() => r()));
const settle = async () => {
  await frame();
  await frame();
};

let current: { controller: SuiteController; container: HTMLElement } | null = null;

const api = {
  variant: __VARIANT__,
  suites: suites.map(({ name, title, description, bound }) => ({ name, title, description, bound })),
  async mount(name: string) {
    api.unmount();
    const suite = suites.find((s) => s.name === name)!;
    const container = document.createElement('div');
    document.getElementById('root')!.appendChild(container);
    const controller = await suite.mount(container);
    current = { controller, container };
    await settle();
  },
  /** Run n updates, each followed by two frames so all scheduled work completes. */
  async run(n: number, offset = 0, noop = false) {
    const start = window.__renders;
    const t0 = performance.now();
    for (let i = 0; i < n; i++) {
      if (!noop) current!.controller.update(offset + i);
      await settle();
    }
    return { renders: window.__renders - start, wallMs: performance.now() - t0 };
  },
  html() {
    return current?.container.innerHTML ?? '';
  },
  unmount() {
    if (!current) return;
    current.controller.unmount();
    current.container.remove();
    current = null;
  },
};

(window as any).__bench = api;

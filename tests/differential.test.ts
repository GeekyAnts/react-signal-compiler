// @vitest-environment jsdom
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { fireEvent } from '@testing-library/dom';
import { renderToStringAll, runDifferential, type Step } from './helpers/differential.ts';

const fixture = (name: string) => readFileSync(join(import.meta.dirname, 'fixtures', `${name}.tsx`), 'utf8');
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
const click = (id: string): Step => ({ ui }) => void fireEvent.click(ui.getByTestId(id));
const times = (n: number, step: Step): Step[] => Array.from({ length: n }, () => step);

interface Case {
  name: string;
  steps: Step[];
  /** Components that must never re-render after mount in the signal build (G3). */
  noRerender?: string[];
  /** Expected render counts in the signal build after the last step (non-strict). */
  finalRenders?: Record<string, number>;
  /** Expected classification of each state variable, per component. */
  statuses?: Record<string, Record<string, string>>;
}

const CASES: Case[] = [
  {
    name: 'counter',
    steps: [click('inc'), click('inc'), click('twice-value'), click('twice-updater'), click('inc'), click('reset')],
    noRerender: ['App'],
  },
  {
    name: 'attributes',
    steps: [click('toggle'), click('inc'), click('inc'), click('toggle'), click('inc'), click('toggle')],
    noRerender: ['App'],
  },
  {
    name: 'styles',
    steps: [click('grow'), click('toggle'), click('grow'), click('toggle'), click('toggle')],
    noRerender: ['App'],
  },
  {
    name: 'mixed',
    steps: [
      ({ ui }) => void fireEvent.focusIn(ui.getByTestId('q')),
      ({ ui }) => void fireEvent.change(ui.getByTestId('q'), { target: { value: 'an' } }),
      ({ ui }) => void fireEvent.focusOut(ui.getByTestId('q')),
      ({ ui }) => void fireEvent.focusIn(ui.getByTestId('q')),
      ({ ui }) => void fireEvent.change(ui.getByTestId('q'), { target: { value: 'zzz' } }),
    ],
    // focus/blur do not re-render; the two query changes do.
    finalRenders: { Search: 3 },
  },
  {
    name: 'refs',
    steps: [click('color'), click('read'), click('shown'), click('color'), click('shown'), click('read'), click('color')],
  },
  {
    name: 'closures',
    steps: [
      ({ ui }) => void fireEvent.click(ui.getByTestId('badge')),
      click('prefix'),
      ({ ui }) => void fireEvent.click(ui.getByTestId('badge')),
      click('tone'),
      ({ ui }) => void fireEvent.click(ui.getByTestId('badge')),
      click('tone'),
      click('prefix'),
      ({ ui }) => void fireEvent.click(ui.getByTestId('badge')),
    ],
  },
  {
    name: 'async',
    steps: [
      async ({ module }) => {
        module.external.tick();
        await sleep(5);
      },
      async ({ module }) => {
        module.external.tick();
        module.external.tick();
        module.external.tick();
        await sleep(5);
      },
      async ({ ui }) => {
        fireEvent.click(ui.getByTestId('load'));
        await sleep(1);
      },
    ],
    noRerender: ['App'],
  },
  {
    name: 'handlers',
    steps: [click('s-up'), click('s-up'), click('t-up'), click('t-up'), click('s-down'), click('reset'), ...times(4, click('t-down'))],
    noRerender: ['App'],
  },
  {
    name: 'render-props',
    steps: [click('inc'), click('inc')],
    noRerender: ['App', 'Panel'],
  },
  {
    name: 'deopts',
    steps: [click('all'), click('all'), click('all')],
    statuses: {
      App: { a: 'render-tracked', b: 'render-tracked', c: 'render-tracked', d: 'render-tracked', e: 'render-tracked', f: 'render-tracked', effectLog: 'fine-grained' },
    },
    // React renders twice per click (click, then the effect's update); the
    // effect's update only touches a text leaf here.
    finalRenders: { App: 4 },
  },
  {
    name: 'shared-element',
    steps: [click('toggle'), click('toggle'), click('toggle')],
    noRerender: ['App'],
  },
  {
    name: 'text-values',
    steps: times(10, click('next')),
    // Text is written directly. This fixture cycles the value through empty
    // and non-empty almost every step, and each such change (a text node
    // appearing or disappearing) is handed to React, so App renders 7 times.
    finalRenders: { App: 8 },
  },
  {
    name: 'cart',
    steps: [click('more'), click('coupon'), click('add'), click('more'), click('tax'), click('coupon'), click('add'), click('tax'), ...times(6, click('more'))],
    statuses: {
      Summary: { items: 'fine-grained', taxRate: 'fine-grained', qty: 'fine-grained', coupon: 'fine-grained', subtotal: 'fine-grained', discount: 'fine-grained', total: 'fine-grained', expensive: 'fine-grained' },
    },
  },
  {
    name: 'list',
    steps: [
      click('create'),
      click('select-3'),
      click('update'),
      click('append'),
      click('select-6'),
      click('swap'),
      click('remove-4'),
      click('reverse'),
      click('update'),
      click('clear'),
      click('create'),
      click('select-12'),
    ],
    noRerender: ['App'],
    // Rows render only when they mount: 8 + 3 + 8. Select, update, swap,
    // remove and reverse go through bindings and $For.
    finalRenders: { App: 1, Row: 19 },
    statuses: { App: { items: 'fine-grained', selected: 'fine-grained' } },
  },
  {
    name: 'form',
    steps: [
      ({ ui }) => void fireEvent.focus(ui.getByTestId('name')),
      ({ ui }) => void fireEvent.change(ui.getByTestId('name'), { target: { value: 'Ada' } }),
      ({ ui }) => void fireEvent.change(ui.getByTestId('name'), { target: { value: 'Ada L' } }),
      ({ ui }) => void fireEvent.focus(ui.getByTestId('city')),
      ({ ui }) => void fireEvent.change(ui.getByTestId('city'), { target: { value: 'London' } }),
      ({ ui }) => void fireEvent.change(ui.getByTestId('name'), { target: { value: '' } }),
    ],
    noRerender: ['App'],
    // Four fields mount; each value change re-renders only its own field.
    finalRenders: { App: 1, Field: 8 },
  },
  {
    name: 'props',
    steps: [click('inc'), click('rename'), click('inc'), click('other'), ...times(4, click('inc')), click('reset'), click('rename'), click('other')],
    // App re-renders only for `other`, which goes to an uncompiled component.
    finalRenders: { App: 3, Meter: 6, Caption: 6, Toolbar: 3, Plain: 3 },
    statuses: { App: { n: 'fine-grained', name: 'fine-grained', other: 'fine-grained' } },
  },
  {
    name: 'nested',
    steps: [
      click('item-2'),
      click('rename'),
      ({ ui }) => void fireEvent.change(ui.getByTestId('q'), { target: { value: 'pe' } }),
      click('item-5'),
      click('reverse'),
      click('add'),
      ({ ui }) => void fireEvent.change(ui.getByTestId('q'), { target: { value: '' } }),
      click('item-7'),
      click('drop'),
      click('reverse'),
      click('drop'),
    ],
    statuses: { App: { groups: 'fine-grained', selected: 'fine-grained', query: 'render-tracked', nextId: 'fine-grained' } },
  },
  {
    name: 'guarded',
    steps: [click('inc'), click('login'), click('inc'), click('login'), click('inc'), ...times(8, click('inc')), click('login'), click('login')],
    statuses: { App: { open: 'render-tracked', user: 'fine-grained', n: 'fine-grained' } },
  },
  {
    name: 'narrow',
    // n: 0→7 (App re-renders when n % 2 flips and when doubled crosses 6), m: 1→5.
    steps: [...times(7, click('n')), ...times(4, click('m'))],
    statuses: { App: { n: 'fine-grained', m: 'fine-grained', doubled: 'fine-grained', tripled: 'fine-grained', parity: 'fine-grained' } },
    // Mount, 7 parity flips, doubled > 6 once, m > 3 once. Badge binds both props.
    finalRenders: { App: 10, Badge: 1 },
  },
  {
    name: 'todo',
    steps: [
      click('add'), // empty draft: flash, fine-grained
      ({ ui }) => void fireEvent.change(ui.getByTestId('draft'), { target: { value: 'Ship M1' } }),
      click('add'),
      ({ container }) => void fireEvent.mouseOver(container.querySelectorAll('li')[1]!),
      ({ container }) => void fireEvent.mouseOut(container.querySelectorAll('li')[1]!, { relatedTarget: document.body }),
      ({ container }) => void fireEvent.click(container.querySelectorAll('input[type=checkbox]')[1]!),
      click('filter-open'),
      click('filter-done'),
      click('filter-all'),
      ({ container }) => void fireEvent.mouseOver(container.querySelectorAll('li')[0]!),
      click('remove-1'),
      click('add'),
    ],
  },
  {
    // Single-use derived values folded into their bindings stay right across
    // re-renders (open) and keyed remounts (epoch) under React Compiler too.
    name: 'folded',
    steps: [
      click('inc'), click('inc'), click('open'), click('inc'), click('remount'), click('inc'),
      click('open'), click('dec'), click('remount'), click('dec'), click('inc'), click('remount'),
    ],
    statuses: {
      App: {
        n: 'fine-grained', open: 'render-tracked', epoch: 'render-tracked',
        pct: 'fine-grained', cls: 'fine-grained', label: 'fine-grained', doubled: 'fine-grained', big: 'fine-grained', rounded: 'fine-grained', names: 'fine-grained',
      },
    },
    // Mount, 2 open toggles, 3 remounts; the 7 changes to n are bound.
    finalRenders: { App: 6 },
  },
  {
    // Store, reducer and context updates stay with React (and re-render); the
    // useState next to them is still taken over.
    name: 'stores',
    steps: [
      click('inc'), click('open'), click('inc'), click('rename'), click('inc'), click('open'),
      click('up'), click('label'), click('up'), click('down'), click('label'),
      click('theme'), click('open'), click('inc'), click('theme'),
    ],
    // store and theme go to Providers, which decline signals at run time
    // (acceptsSignal), so App tracks them and re-renders when theme changes.
    statuses: { Counter: { open: 'fine-grained' }, Steps: { label: 'fine-grained' }, App: { store: 'fine-grained', theme: 'fine-grained' } },
    // App: mount + 2 theme changes. Counter: mount + 5 store updates + 2 theme
    // changes; its 3 open toggles are bound. Steps: mount + 3 reducer moves +
    // 2 re-renders of App; its 2 label changes are bound.
    finalRenders: { App: 3, Counter: 8, Steps: 6 },
  },
];

afterEach(() => {
  vi.restoreAllMocks();
});

describe('differential: compiled DOM matches React after every step', () => {
  for (const c of CASES) {
    for (const strict of [false, true]) {
      it(`${c.name}${strict ? ' (StrictMode)' : ''}`, async () => {
        const errors: unknown[][] = [];
        vi.spyOn(console, 'error').mockImplementation((...args) => void errors.push(args));
        const result = await runDifferential(fixture(c.name), c.steps, { strict });
        expect(errors.map((e) => String(e[0]).slice(0, 200))).toEqual([]);
        if (!strict) {
          const log = result.renderLog.signals;
          const last = log[log.length - 1]!;
          for (const name of c.noRerender ?? []) {
            expect(last[name], `${name} re-rendered in the signal build`).toBe(log[0]![name]);
          }
          for (const [component, expected] of Object.entries(c.statuses ?? {})) {
            const report = result.mounted.signals.report.components.find((x: any) => x.name === component);
            const actual = Object.fromEntries(report.signals.map((s: any) => [s.name, s.status]));
            expect(actual).toEqual(expected);
          }
          for (const [name, count] of Object.entries(c.finalRenders ?? {})) {
            expect(last[name], `${name} render count`).toBe(count);
          }
        }
      });
    }
  }
});

describe('hydration: server HTML hydrates without errors and stays in sync', () => {
  for (const c of CASES) {
    it(c.name, async () => {
      const errors: unknown[][] = [];
      vi.spyOn(console, 'error').mockImplementation((...args) => void errors.push(args));
      await runDifferential(fixture(c.name), c.steps, { hydrate: true });
      expect(errors.map((e) => String(e[0]).slice(0, 200))).toEqual([]);
    });
  }
});

describe('SSR output is identical (G4)', () => {
  for (const c of CASES) {
    it(c.name, () => {
      const html = renderToStringAll(fixture(c.name));
      expect(html.signals).toBe(html.react);
      expect(html['signals+rc']).toBe(html.react);
    });
  }
});

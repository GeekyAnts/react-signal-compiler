// @vitest-environment jsdom
/**
 * setProp / setStyle must leave the DOM exactly as React would after the same
 * update. For each case we render `from` with React, then either let React
 * update to `to` or call our writer with `to`, and compare the element.
 */
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { act, createElement } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { isBindableProp, setProp, setStyle } from '@react-signal-compiler/dom';

(globalThis as any).IS_REACT_ACT_ENVIRONMENT = false;

const VALUES: unknown[] = [
  undefined,
  null,
  true,
  false,
  '',
  'text',
  ' padded ',
  0,
  1,
  -1,
  2.5,
  NaN,
  'javascript:alert(1)',
  '  JaVaScRiPt:alert(1)',
  () => {},
  Symbol('s'),
];

type Case = { tag: string; prop: string; svg?: boolean };

const CASES: Case[] = [
  { tag: 'div', prop: 'className' },
  { tag: 'div', prop: 'id' },
  { tag: 'div', prop: 'title' },
  { tag: 'div', prop: 'tabIndex' },
  { tag: 'div', prop: 'dir' },
  { tag: 'div', prop: 'role' },
  { tag: 'img', prop: 'width' },
  { tag: 'img', prop: 'height' },
  { tag: 'img', prop: 'src' },
  { tag: 'img', prop: 'srcSet' },
  { tag: 'img', prop: 'crossOrigin' },
  { tag: 'a', prop: 'href' },
  { tag: 'link', prop: 'href' },
  { tag: 'a', prop: 'download' },
  { tag: 'div', prop: 'data' },
  { tag: 'object', prop: 'data' },
  { tag: 'div', prop: 'contentEditable' },
  { tag: 'div', prop: 'spellCheck' },
  { tag: 'div', prop: 'draggable' },
  { tag: 'div', prop: 'hidden' },
  { tag: 'div', prop: 'inert' },
  { tag: 'button', prop: 'disabled' },
  { tag: 'details', prop: 'open' },
  { tag: 'textarea', prop: 'cols' },
  { tag: 'textarea', prop: 'rows' },
  { tag: 'col', prop: 'span' },
  { tag: 'td', prop: 'rowSpan' },
  { tag: 'ol', prop: 'start' },
  { tag: 'label', prop: 'htmlFor' },
  { tag: 'div', prop: 'aria-label' },
  { tag: 'div', prop: 'aria-hidden' },
  { tag: 'div', prop: 'data-foo' },
  { tag: 'div', prop: 'fooBar' },
  { tag: 'input', prop: 'autoComplete' },
  { tag: 'input', prop: 'placeholder' },
  { tag: 'button', prop: 'popoverTarget' },
  { tag: 'svg', prop: 'viewBox', svg: true },
  { tag: 'path', prop: 'strokeWidth', svg: true },
  { tag: 'path', prop: 'fill', svg: true },
  { tag: 'path', prop: 'd', svg: true },
  { tag: 'circle', prop: 'r', svg: true },
  { tag: 'path', prop: 'transform', svg: true },
];

const STYLE_NAMES = ['width', 'opacity', 'zIndex', 'lineHeight', 'float', '--x', 'marginTop', 'flex', 'color'];
const STYLE_VALUES: unknown[] = [undefined, null, true, false, '', 0, 10, 1.5, '10px', ' 5em ', 'red'];

let container: HTMLDivElement;
let root: Root;

// Render through act(): every commit also schedules React's passive-effect
// flush on its scheduler, and act runs that work before returning. With
// flushSync, thousands of those callbacks could still be queued when the file
// ended and run after the DOM environment was gone (window is not defined).
(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

beforeAll(() => {
  vi.spyOn(console, 'error').mockImplementation(() => {});
});
afterAll(() => {
  vi.restoreAllMocks();
});

function mount(element: React.ReactElement): void {
  container = document.createElement('div');
  root = createRoot(container);
  act(() => root.render(element));
}

function unmount(): void {
  act(() => root.unmount());
}

function render(c: Case, value: unknown): React.ReactElement {
  const el = createElement(c.tag, { [c.prop]: value, id: c.prop === 'id' ? value : 'target' } as any);
  return c.svg && c.tag !== 'svg' ? createElement('svg', null, el) : el;
}

function target(c: Case): Element {
  return container.querySelector(c.tag)!;
}

function snapshot(el: Element): string {
  return Array.from(el.attributes)
    .map((a) => `${a.name}=${JSON.stringify(a.value)}`)
    .sort()
    .join(' ');
}

function label(v: unknown): string {
  if (typeof v === 'function') return 'fn';
  if (typeof v === 'symbol') return 'symbol';
  return JSON.stringify(v) ?? String(v);
}

describe('setProp matches React DOM', () => {
  for (const c of CASES) {
    it(`<${c.tag} ${c.prop}>`, () => {
      expect(isBindableProp(c.tag, c.prop)).toBe(true);
      const mismatches: string[] = [];
      for (const from of VALUES) {
        for (const to of VALUES) {
          if (c.prop === 'id') continue; // id doubles as our locator
          // React's own commitMount assigns img.src/srcset as properties and
          // throws for a Symbol, so that starting state cannot exist.
          if (c.tag === 'img' && typeof from === 'symbol') continue;
          mount(render(c, from));
          act(() => root.render(render(c, to)));
          const expected = snapshot(target(c));
          unmount();

          mount(render(c, from));
          // Bindings skip unchanged values, as React skips unchanged props.
          if (!Object.is(from, to)) setProp(target(c), c.prop, to);
          const actual = snapshot(target(c));
          unmount();

          if (expected !== actual) {
            mismatches.push(`${label(from)} -> ${label(to)}: react [${expected}] ours [${actual}]`);
          }
        }
      }
      expect(mismatches).toEqual([]);
    });
  }
});

describe('setStyle matches React DOM', () => {
  for (const name of STYLE_NAMES) {
    it(`style.${name}`, () => {
      const mismatches: string[] = [];
      for (const from of STYLE_VALUES) {
        for (const to of STYLE_VALUES) {
          const el = (v: unknown) => createElement('div', { style: { [name]: v } });
          mount(el(from));
          act(() => root.render(el(to)));
          const expected = container.firstElementChild!.getAttribute('style');
          unmount();

          mount(el(from));
          if (!Object.is(from, to)) setStyle(container.firstElementChild as HTMLElement, name, to);
          const actual = container.firstElementChild!.getAttribute('style');
          unmount();

          // React leaves `style=""` behind in some cases where we do too; treat
          // a missing attribute and an empty one as equal.
          if ((expected ?? '') !== (actual ?? '')) {
            mismatches.push(`${label(from)} -> ${label(to)}: react [${expected}] ours [${actual}]`);
          }
        }
      }
      expect(mismatches).toEqual([]);
    });
  }
});

describe('isBindableProp exclusions (§7.3)', () => {
  it.each([
    ['input', 'value'],
    ['input', 'checked'],
    ['input', 'type'],
    ['input', 'name'],
    ['input', 'defaultValue'],
    ['select', 'value'],
    ['option', 'selected'],
    ['textarea', 'value'],
    ['div', 'children'],
    ['div', 'onClick'],
    ['div', 'key'],
    ['div', 'ref'],
    ['div', 'style'],
    ['div', 'dangerouslySetInnerHTML'],
    ['div', 'suppressHydrationWarning'],
    ['div', 'is'],
    ['use', 'xlinkHref'],
    ['my-element', 'title'],
    ['input', 'autoFocus'],
    ['form', 'action'],
    ['video', 'muted'],
  ])('<%s %s> is not bindable', (tag, prop) => {
    expect(isBindableProp(tag, prop)).toBe(false);
  });
});

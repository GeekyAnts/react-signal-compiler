/**
 * Golden compile tests (SPEC §17): source → emitted code for every §7.2 row
 * the M1 compiler handles, and the classification it reports.
 */
import { describe, expect, it } from 'vitest';
import { transformSync } from '@babel/core';
import signalCompiler, { type Options } from '@react-signal-compiler/compiler';

function compile(body: string, opts: Options = {}, header = "import { useState, useEffect, useMemo, useCallback, useRef } from 'react';") {
  const result = transformSync(`${header}\n${body}`, {
    filename: 'golden.jsx',
    babelrc: false,
    configFile: false,
    plugins: [[signalCompiler, opts], '@babel/plugin-syntax-jsx'],
  })!;
  const report = (result.metadata as any).signals ?? { components: [] };
  const statuses: Record<string, string> = {};
  const reads: Record<string, string[]> = {};
  /** Row components lifted out of .map callbacks: reads of their props, by row name. */
  const rows: Record<string, Record<string, string[]>> = {};
  for (const c of report.components) {
    for (const s of c.signals) {
      const kinds = s.reads.map((r: any) => (r.kind === 'deopt' ? `deopt:${r.rule}` : r.kind));
      if (c.rowOf) (rows[c.name] ??= {})[s.name] = kinds;
      else {
        statuses[s.name] = s.status;
        reads[s.name] = kinds;
      }
    }
  }
  return { code: result.code!, statuses, reads, rows, report };
}

describe('bindable reads', () => {
  it('R1 only child of a host element → direct text binding (#text + bound)', () => {
    const r = compile(`function C() { const [n, setN] = useState(0); return <p>{n}</p>; }`);
    expect(r.code).toMatchSnapshot();
    expect(r.reads.n).toEqual(['content']);
  });

  it('R1 text hole among other text children → text nodes bound by position', () => {
    const r = compile(`function C() { const [n, setN] = useState(0); return <p>{n} items, <b>static</b> {n * 2}</p>; }`);
    expect(r.code).toMatchSnapshot();
    expect(r.reads.n).toEqual(['textNode', 'textNode']);
  });

  it('R1 text hole in a render prop → $Text leaf', () => {
    const r = compile(`function C() { const [n, setN] = useState(0); return <List render={(r) => <li>{r}: {n}</li>} />; }`);
    expect(r.code).toMatchSnapshot();
    expect(r.reads.n).toEqual(['text']);
  });

  it('a component child among the text falls back to $Text', () => {
    const r = compile(`function C() { const [n, setN] = useState(0); return <p>{n} <Icon /></p>; }`);
    expect(r.reads.n).toEqual(['text']);
  });

  it('R2 attribute → useBind + committed value in the vdom', () => {
    const r = compile(`function C() { const [on, setOn] = useState(false); return <div className={on ? 'on' : 'off'} aria-pressed={on} />; }`);
    expect(r.code).toMatchSnapshot();
    expect(r.reads.on).toEqual(['attr', 'attr']);
  });

  it('R3 style properties → one binding per property', () => {
    const r = compile(`function C() { const [w, setW] = useState(1); return <div style={{ width: w, color: 'red', opacity: w / 10 }} />; }`);
    expect(r.code).toMatchSnapshot();
    expect(r.reads.w).toEqual(['style', 'style']);
  });

  it('R4 expression in a text hole that cannot be tracked by position → useComputed + $Text', () => {
    const r = compile(`function C({ unit }) { const [n, setN] = useState(0); return <p>{n * 2} <Unit value={unit} /></p>; }`);
    expect(r.code).toMatchSnapshot();
    expect(r.reads.n).toEqual(['textExpr']);
  });

  it('R4 expression as an only child → direct text binding', () => {
    const r = compile(`function C() { const [p, setP] = useState(1); return <td className={p > 1 ? 'up' : ''}>{p.toFixed(2)}</td>; }`);
    expect(r.code).toMatchSnapshot();
    expect(r.reads.p).toEqual(['attr', 'content']);
  });

  it('R6 handler reads → peek(), including named handlers and handlers calling handlers', () => {
    const r = compile(`
      function C() {
        const [n, setN] = useState(0);
        const log = () => console.log(n);
        function inc() { log(); setN(n + 1); }
        return <button onClick={inc} onDoubleClick={() => setN(n + 2)}>+</button>;
      }`);
    expect(r.code).toMatchSnapshot();
    expect(r.statuses.n).toBe('fine-grained');
    expect(r.reads.n).toEqual(['snapshot', 'snapshot', 'snapshot']);
  });

  it('R5 derived consts → useComputed, including chains and callbacks in the initializer', () => {
    const r = compile(`
      function C({ items, tax }) {
        const [qty, setQty] = useState(1);
        const subtotal = items.reduce((s, i) => s + i.price * qty, 0);
        const total = subtotal * (1 + tax);
        const big = total > 100;
        return <p className={big ? 'big' : ''} onClick={() => setQty(qty + 1)}>{total.toFixed(2)} ({subtotal})</p>;
      }`);
    expect(r.code).toMatchSnapshot();
    expect(r.statuses).toEqual({ items: 'fine-grained', tax: 'fine-grained', qty: 'fine-grained', subtotal: 'fine-grained', total: 'fine-grained', big: 'fine-grained' });
    expect(r.reads.qty).toEqual(['derived', 'snapshot']);
  });

  it('folds a cheap derived value read once by a binding into it; keeps computeds otherwise', () => {
    const r = compile(`
      function C({ ball, frame }) {
        const [n, setN] = useState(0);
        const x = (ball.x + frame * ball.speed) % 100;
        const pct = Math.round(n / 3);
        const twice = n * 2;
        const sum = [n, n].reduce((a, b) => a + b, 0);
        const memo = useMemo(() => n + 1, [n]);
        const big = twice > 4 ? 'big' : '';
        return (
          <div style={{ transform: \`translate(\${x}px)\`, width: pct }} className={big} title={String(twice)} onClick={() => setN(n + 1)}>
            {twice} {sum} {memo}
          </div>
        );
      }`);
    expect(r.code).toMatchSnapshot();
    const folded = Object.fromEntries(r.report.components[0].signals.map((s: any) => [s.name, !!s.folded]));
    // x and pct: one style read each, cheap. big: one class read, reads a computed.
    // twice: read three times. sum: has a callback. memo: useMemo stays a computed.
    expect(folded).toEqual({ ball: false, frame: false, n: false, x: true, pct: true, twice: false, sum: false, memo: false, big: true });
    expect(r.code).not.toMatch(/const (x|pct|big)\b/);
    expect(r.code).toMatch(/const twice\$ = useComputed/);
  });

  it('R5 demotes a derived const with a render-path read; what it reads is tracked narrowly', () => {
    const r = compile(`
      function C() {
        const [n, setN] = useState(0);
        const [m, setM] = useState(0);
        const big = n > 3;
        const label = 'm=' + m;
        return <div title={label}>{big ? <b /> : null}</div>;
      }`);
    expect(r.statuses).toEqual({ n: 'fine-grained', m: 'fine-grained', label: 'fine-grained' });
    expect(r.reads.n).toEqual(['tracked']);
    expect(r.code).toContain('const big = unwrapTracked(_t);');
  });

  it('a keyed map callback becomes a row component; a render prop text hole binds as $Text', () => {
    const r = compile(`function C({ rows }) { const [n, setN] = useState(0); return <ul>{rows.map(r => <li key={r}>{n}</li>)}<P render={() => <b>{n}</b>} /></ul>; }`);
    expect(r.reads.n).toEqual(['capture', 'text']);
  });

  it('merges the user ref through useBind', () => {
    const r = compile(`function C() { const ref = useRef(null); const [on, setOn] = useState(false); return <div ref={ref} title={on ? 'y' : 'n'} />; }`);
    expect(r.code).toMatchSnapshot();
    expect(r.code).toContain('useBind([{');
    expect(r.code).toContain('$ref: ref');
  });

  it('places hooks before the first statement that can return', () => {
    const r = compile(`
      function C({ items }) {
        const [open, setOpen] = useState(false);
        if (!items.length) return null;
        return <div className={open ? 'open' : ''} />;
      }`);
    expect(r.code).toMatchSnapshot();
    expect(r.code.indexOf('useBind')).toBeLessThan(r.code.indexOf('if (!items.length)'));
  });

  it('places a hook before the statement holding its element', () => {
    const r = compile(`function C() { const [on, setOn] = useState(false); const badge = <i className={on ? 'a' : 'b'} />; return <p>{badge}{badge}</p>; }`);
    expect(r.code.indexOf('useBind')).toBeLessThan(r.code.indexOf('const badge'));
  });

  it('handles TypeScript casts around style objects', () => {
    const result = transformSync(
      `import { useState } from 'react';\nfunction C() { const [w, setW] = useState<number>(1); return <div style={{ width: w } as React.CSSProperties} />; }`,
      { filename: 'g.tsx', babelrc: false, configFile: false, presets: ['@babel/preset-typescript'], plugins: [[signalCompiler, {}], '@babel/plugin-syntax-jsx'] },
    )!;
    expect((result.metadata as any).signals.components[0].signals[0].status).toBe('fine-grained');
  });
});

describe('deopts: the signal stays useState and the component re-renders as in React', () => {
  const cases: [string, string, string][] = [
    ['R11 element choice', `return <div>{n ? <A /> : <B />}</div>;`, 'deopt:R11'],
    ['R11 bare condition', `if (n) return null; return <p />;`, 'deopt:R11'],
    ['R5 alias read where nothing binds', `const d = n; return <input value={d} />;`, 'deopt:R5'],
    ['R7 effect dependency (M2)', `useEffect(() => {}, [n]); return <p />;`, 'deopt:R7'],
    ['R8 memo dependency (M2)', `const m = useMemo(() => 1, [n]); return <p>{m}</p>;`, 'deopt:R8'],
    ['R10 one of several children of a component', `return <Child>{n} items</Child>;`, 'deopt:R10'],
    ['R10 component chosen at runtime', `const Pick = rest ? A : B; return <Pick value={n} />;`, 'deopt:R10'],
    ['R12 argument to a hook', `useThing(n); return <p />;`, 'deopt:R12'],
    ['R13 spread on the element', `return <div {...rest} title={n} />;`, 'deopt:R13'],
    ['R13 non-literal style', `return <div style={n} />;`, 'deopt:R13'],
    ['R14 key', `return <p key={n} />;`, 'deopt:R14'],
    ['§7.3 input value', `return <input value={n} />;`, 'deopt:R15'],
    ['§7.3 checked', `return <input type="checkbox" checked={n} />;`, 'deopt:R15'],
    ['§7.3 custom element', `return <my-el title={n} />;`, 'deopt:R15'],
    ['textarea children', `return <textarea>{n}</textarea>;`, 'deopt:R15'],
    ['map callback without a key', `return <ul>{[1].map(i => <li className={n ? 'a' : 'b'} />)}</ul>;`, 'deopt:R11'],
    ['side effects in a bound expression', `let x = 0; return <p title={(x = n)} />;`, 'deopt:R15'],
    ['useCallback body', `const f = useCallback(() => n, [n]); return <p onClick={f} />;`, 'deopt:R8'],
  ];
  for (const [name, body, expected] of cases) {
    it(name, () => {
      const r = compile(`function C({ rest }) { const [n, setN] = useState(0); ${body} }`);
      expect(r.statuses.n).toBe('render-tracked');
      expect(r.reads.n).toContain(expected);
      expect(r.code).not.toContain('useSignalState');
    });
  }

  it('deopts per signal: one render-path read does not stop another signal binding', () => {
    const r = compile(`function C() { const [a, setA] = useState(0); const [b, setB] = useState(0); return <div title={b}>{a ? <i /> : null}</div>; }`);
    expect(r.statuses).toEqual({ a: 'render-tracked', b: 'fine-grained' });
  });

  it('leaves never-read state alone (force-update idiom)', () => {
    const r = compile(`function C() { const [, force] = useState(0); const [tick, setTick] = useState(0); return <p onClick={() => force(x => x + 1)} />; }`);
    expect(r.statuses).toEqual({ tick: 'unread' });
    expect(r.code).not.toContain('useSignalState');
  });

  it('callbackIdentity strict: on* callbacks passed to components deopt', () => {
    const body = `function C() { const [n, setN] = useState(0); return <Child onPick={() => setN(n + 1)} />; }`;
    expect(compile(body).statuses.n).toBe('fine-grained');
    expect(compile(body, { callbackIdentity: 'strict' }).statuses.n).toBe('render-tracked');
  });

  it('component on* callbacks that build JSX are render props, not handlers', () => {
    const r = compile(`function C() { const [n, setN] = useState(0); return <Child onRender={() => <i title={String(n)} />} />; }`);
    expect(r.statuses.n).toBe('render-tracked');
  });
});

describe('M3: signal props (§9.1)', () => {
  it('a prop to an imported component: the signal if it accepts one, else the tracked value', () => {
    const r = compile(`function C() { const [n, setN] = useState(0); return <Child value={n} label={'#' + n} />; }`, {}, `import { useState } from 'react'; import { Child } from './child';`);
    expect(r.code).toMatchSnapshot();
    expect(r.reads.n).toEqual(['prop', 'prop']);
    expect(r.code).toContain("acceptsSignal(Child, \"value\")");
  });

  it('a prop to a component of the same module is decided at compile time', () => {
    const r = compile(`
      function Child({ value }) { return <b>{value}</b>; }
      function C() { const [n, setN] = useState(0); return <Child value={n} />; }`);
    expect(r.code).toMatchSnapshot();
    expect(r.code).not.toContain('acceptsSignal');
    expect(r.code).toContain('<Child value={n$} />');
    expect(r.code).toContain('markSignalAware(Child, ["value"])');
  });

  it('the only child of a component is its children prop', () => {
    const r = compile(`function C() { const [n, setN] = useState(0); return <Child>{n}</Child>; }`);
    expect(r.reads.n).toEqual(['prop']);
  });

  it('a child binds its props, and lists the ones it accepts as signals', () => {
    const r = compile(`function Row({ label, on = false, items }) { return <li className={on ? 'on' : ''}>{label}{items.length}</li>; }`);
    expect(r.code).toMatchSnapshot();
    expect(r.code).toContain('orDefault(readProp(on), false)');
    expect(r.code).toContain('markSignalAware(Row, ["label", "on", "items"])');
  });

  it('props.x is read as a destructured prop', () => {
    const r = compile(`function Row(props) { return <li title={props.title} onClick={() => props.onPick(props.id)}>x</li>; }`);
    expect(r.code).toMatchSnapshot();
    expect(r.code).toContain('markSignalAware(Row, ["title", "onPick", "id"])');
  });

  it('a prop read on the render path is not accepted as a signal', () => {
    const r = compile(`function Row({ items, title }) { return <ul title={title}>{items.map((i) => <li>{i}</li>)}</ul>; }`);
    expect(r.code).toContain('markSignalAware(Row, ["title"])');
  });

  it('props that cannot all be found statically are never accepted as signals', () => {
    const r = compile(`function Row({ title, ...rest }) { return <li title={title} {...rest} />; }`);
    expect(r.code).not.toContain('markSignalAware');
  });

  it('expression-bodied arrow components', () => {
    const r = compile(`const Row = ({ title }) => <li title={title} />;`);
    expect(r.code).toContain('markSignalAware(Row, ["title"])');
  });
});

describe('M4: keyed lists (§10)', () => {
  it('a map over state becomes $For with a row component', () => {
    const r = compile(`
      function List() {
        const [items, setItems] = useState([]);
        const [sel, setSel] = useState(0);
        return <ul>{items.map((item, i) => <li key={item.id} className={item.id === sel ? 'sel' : ''} onClick={() => setSel(item.id)}>{i + 1}. {item.label}</li>)}</ul>;
      }`);
    expect(r.code).toMatchSnapshot();
    expect(r.reads.items).toEqual(['each']);
    expect(r.reads.sel).toEqual(['capture']);
    expect(r.rows.List$Row0).toEqual({ item: ['attr', 'snapshot', 'textNode'], i: ['textNode'], sel: ['attr'] });
    expect(r.code).toContain('<$For each={items$} getKey={List$Row0$key} row={List$Row0$} props={{');
    expect(r.code).toContain('rowComponent(List$Row0, ["$item", "$index", "sel"])');
  });

  it('a map over a plain array: rows still bind the state they capture', () => {
    const r = compile(`
      const FIELDS = ['a', 'b'];
      function Form() {
        const [values, setValues] = useState({});
        return <form>{FIELDS.map((f) => <label key={f} className={values[f] ? 'filled' : ''}><input value={values[f] ?? ''} onChange={(e) => setValues({ ...values, [f]: e.target.value })} /></label>)}</form>;
      }`);
    expect(r.code).toMatchSnapshot();
    expect(r.code).toContain('<$For each={FIELDS}');
    expect(r.code).toContain('useTrackedComputed(() => pick(values, f) ??');
  });

  it('rows read shared state by key with pick(), but keep `this` for method calls', () => {
    const r = compile(`
      function Grid() {
        const [labels, setLabels] = useState({});
        const [fmt, setFmt] = useState({ n: (x) => String(x) });
        return <ul>{[1, 2].map((k) => <li key={k} title={labels[k]}>{fmt.n(k)}{fmt['n'](k)}</li>)}</ul>;
      }`);
    expect(r.code).toContain('title: () => pick(labels, k)');
    expect(r.code).toContain("readProp(fmt)['n'](k)");
    expect(r.code).not.toContain("pick(fmt");
  });

  it('derived arrays feed $For through a computed', () => {
    const r = compile(`
      function List() {
        const [items, setItems] = useState([]);
        const [q, setQ] = useState('');
        const visible = items.filter((i) => i.name.includes(q));
        return <ul>{visible.map((i) => <li key={i.id}>{i.name}</li>)}</ul>;
      }`);
    expect(r.statuses).toEqual({ items: 'fine-grained', q: 'fine-grained', visible: 'fine-grained' });
    expect(r.code).toContain('<$For each={visible$}');
  });
});

describe('narrow tracking and useMemo', () => {
  it('a render-path read inside a pure expression re-renders only when the expression changes', () => {
    const r = compile(`function C() { const [n, setN] = useState(0); return <div>{n > 5 ? <A /> : <B />}</div>; }`);
    expect(r.code).toMatchSnapshot();
    expect(r.reads.n).toEqual(['tracked']);
    expect(r.code).toContain('useTrackedComputed(() => n$.get() > 5)');
  });

  it('useMemo becomes a computed', () => {
    const r = compile(`function C() { const [n, setN] = useState(0); const sq = useMemo(() => n * n, [n]); return <p>{sq}</p>; }`);
    expect(r.statuses).toEqual({ n: 'fine-grained', sq: 'fine-grained' });
    expect(r.code).toContain('const sq$ = useComputed(() => n$.get() * n$.get())');
  });
});

describe('escape hatches (§13.5)', () => {
  const body = `function C() { const [n, setN] = useState(0); return <p>{n}</p>; }`;
  it("'use no signals' at file level", () => {
    expect(compile(`'use no signals';\n${body}`, {}, '').code).not.toContain('useSignalState');
  });
  it("'use no signals' in a function", () => {
    const r = compile(`function C() { 'use no signals'; const [n, setN] = useState(0); return <p>{n}</p>; }`);
    expect(r.code).not.toContain('useSignalState');
  });
  it('@signals-skip on a function', () => {
    expect(compile(`/* @signals-skip */ ${body}`).code).not.toContain('useSignalState');
  });
  it('@signals-track on a state variable', () => {
    const r = compile(`function C() { /* @signals-track */ const [n, setN] = useState(0); return <p>{n}</p>; }`);
    expect(r.statuses.n).toBe('forced');
    expect(r.code).not.toContain('useSignalState');
  });
  it('SIGNALS_DISABLE=1', () => {
    process.env.SIGNALS_DISABLE = '1';
    try {
      expect(compile(body).code).not.toContain('useSignalState');
    } finally {
      delete process.env.SIGNALS_DISABLE;
    }
  });
  it('batchHandlers wraps host handlers', () => {
    const r = compile(`function C() { const [n, setN] = useState(0); return <button onClick={() => setN(n + 1)}>{n}</button>; }`, { batchHandlers: true });
    expect(r.code).toContain('onClick={batchedHandler(');
  });
});

describe('imports and markers', () => {
  it('works with React namespace imports and aliased imports', () => {
    const a = compile(`function C() { const [n, setN] = React.useState(0); return <p>{n}</p>; }`, {}, `import * as React from 'react';`);
    expect(a.statuses.n).toBe('fine-grained');
    const b = compile(`function C() { const [n, setN] = useS(0); return <p>{n}</p>; }`, {}, `import { useState as useS } from 'react';`);
    expect(b.statuses.n).toBe('fine-grained');
  });
  it('ignores useState from other modules', () => {
    const r = compile(`function C() { const [n, setN] = useState(0); return <p>{n}</p>; }`, {}, `import { useState } from 'preact/hooks';`);
    expect(r.report.components).toEqual([]);
  });
  it('avoids name collisions', () => {
    const r = compile(`const $Text = 1; function C() { const [n, setN] = useState(0); const n$ = 2; return <p>{n}{n$}{$Text}</p>; }`);
    expect(r.code).toMatchSnapshot();
  });
  it('compiles memo and forwardRef components and marks them', () => {
    const r = compile(`const C = memo(function C() { const [n, setN] = useState(0); return <p>{n}</p>; });`, {}, `import { useState, memo } from 'react';`);
    expect(r.code).toContain('markSignalAware(C)');
  });
});

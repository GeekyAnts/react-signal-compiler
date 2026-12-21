import { describe, expect, it, vi } from 'vitest';
import {
  batch,
  computed,
  createSignal,
  effect,
  flushSync,
  is,
  pick,
  Priority,
  setAfterPaintScheduler,
  untracked,
} from '@react-signal-compiler/core';

const tick = () => new Promise<void>((r) => queueMicrotask(r));

describe('committed and pending values (§6.2)', () => {
  it('set() enqueues; reads return the committed value until flush', () => {
    const s = createSignal(0);
    s.set(1);
    expect(s.peek()).toBe(0);
    expect(s.get()).toBe(0);
    flushSync();
    expect(s.peek()).toBe(1);
  });

  it('flushes in a microtask when set outside a batch', async () => {
    const s = createSignal(0);
    s.set(5);
    expect(s.peek()).toBe(0);
    await tick();
    expect(s.peek()).toBe(5);
  });

  it('batch() flushes synchronously when the outermost batch returns', () => {
    const s = createSignal(0);
    batch(() => {
      s.set(1);
      batch(() => s.set(2));
      expect(s.peek()).toBe(0);
    });
    expect(s.peek()).toBe(2);
  });
});

describe('snapshot semantics (§6.3)', () => {
  it('two value sets based on peek() increment by one, like React', () => {
    const count = createSignal(0);
    batch(() => {
      count.set(count.peek() + 1);
      count.set(count.peek() + 1);
    });
    expect(count.peek()).toBe(1);
  });

  it('two updater functions increment by two, like React', () => {
    const count = createSignal(0);
    batch(() => {
      count.set((c) => c + 1);
      count.set((c) => c + 1);
    });
    expect(count.peek()).toBe(2);
  });

  it('updaters receive the running pending value, mixed with plain values', () => {
    const s = createSignal(1);
    batch(() => {
      s.set((v) => v * 10); // 10
      s.set(3); // 3
      s.set((v) => v + 1); // 4
    });
    expect(s.peek()).toBe(4);
  });
});

describe('equality (§6.5)', () => {
  it('Object.is-equal results cause no notifications', () => {
    const s = createSignal(1);
    const spy = vi.fn();
    const off = s.subscribe(spy);
    batch(() => {
      s.set(2);
      s.set(1);
    });
    expect(spy).not.toHaveBeenCalled();
    batch(() => s.set(NaN));
    expect(spy).toHaveBeenCalledTimes(1);
    batch(() => s.set(NaN));
    expect(spy).toHaveBeenCalledTimes(1);
    off();
  });
});

describe('computed', () => {
  it('is lazy and cached', () => {
    const a = createSignal(1);
    const fn = vi.fn(() => a.get() * 2);
    const c = computed(fn);
    expect(fn).not.toHaveBeenCalled();
    expect(c.peek()).toBe(2);
    expect(c.peek()).toBe(2);
    expect(fn).toHaveBeenCalledTimes(1);
    batch(() => a.set(2));
    expect(fn).toHaveBeenCalledTimes(1);
    expect(c.peek()).toBe(4);
    expect(fn).toHaveBeenCalledTimes(2);
  });

  it('is glitch-free: a diamond never observes an inconsistent state', () => {
    const a = createSignal(1);
    const b = computed(() => a.get() + 1);
    const c = computed(() => a.get() * 10);
    const seen: string[] = [];
    const off = effect(() => {
      seen.push(`${a.get()}:${b.get()}:${c.get()}`);
    });
    batch(() => a.set(2));
    expect(seen).toEqual(['1:2:10', '2:3:20']);
    off();
  });

  it('does not re-run downstream effects when its value is unchanged', () => {
    const a = createSignal(1);
    const parity = computed(() => a.get() % 2);
    const spy = vi.fn(() => {
      parity.get();
    });
    const off = effect(spy);
    batch(() => a.set(3));
    expect(spy).toHaveBeenCalledTimes(1);
    batch(() => a.set(4));
    expect(spy).toHaveBeenCalledTimes(2);
    off();
  });

  it('tracks dynamic dependencies', () => {
    const useA = createSignal(true);
    const a = createSignal('a');
    const b = createSignal('b');
    const c = computed(() => (useA.get() ? a.get() : b.get()));
    const spy = vi.fn(() => {
      c.get();
    });
    const off = effect(spy);
    batch(() => useA.set(false));
    expect(c.peek()).toBe('b');
    const calls = spy.mock.calls.length;
    batch(() => a.set('a2')); // no longer a dependency
    expect(spy.mock.calls.length).toBe(calls);
    batch(() => b.set('b2'));
    expect(c.peek()).toBe('b2');
    off();
  });

  it('rethrows errors from its function and recovers', () => {
    const a = createSignal(0);
    const c = computed(() => {
      if (a.get() === 1) throw new Error('boom');
      return a.get();
    });
    expect(c.peek()).toBe(0);
    batch(() => a.set(1));
    expect(() => c.peek()).toThrow('boom');
    batch(() => a.set(2));
    expect(c.peek()).toBe(2);
  });

  it('_invalidate() forces a recompute that downstream computeds see', () => {
    let factor = 2;
    const a = createSignal(1);
    const c = computed(() => a.get() * factor);
    const d = computed(() => c.get() + 1);
    expect(d.peek()).toBe(3);
    factor = 3;
    c._invalidate();
    expect(d.peek()).toBe(4);
  });
});

describe('effects and flush order (§6.2)', () => {
  it('runs bindings, then notifications, then layout effects, then passive after paint', async () => {
    const pending: (() => void)[] = [];
    setAfterPaintScheduler((cb) => pending.push(cb));
    const s = createSignal(0);
    const order: string[] = [];
    const offs = [
      effect(() => void (s.get() && order.push('passive')), { priority: Priority.Passive }),
      effect(() => void (s.get() && order.push('layout')), { priority: Priority.Layout }),
      s.subscribe(() => order.push('notify')),
      effect(() => void (s.get() && order.push('bind')), { priority: Priority.Bind }),
    ];
    batch(() => s.set(1));
    expect(order).toEqual(['bind', 'notify', 'layout']);
    expect(pending.length).toBe(1);
    pending.shift()!();
    expect(order).toEqual(['bind', 'notify', 'layout', 'passive']);
    offs.forEach((off) => off());
  });

  it('runs the cleanup before each re-run and on dispose', () => {
    const s = createSignal(0);
    const log: string[] = [];
    const off = effect(() => {
      const v = s.get();
      log.push(`run ${v}`);
      return () => log.push(`cleanup ${v}`);
    });
    batch(() => s.set(1));
    off();
    expect(log).toEqual(['run 0', 'cleanup 0', 'run 1', 'cleanup 1']);
  });

  it('loops when an effect writes another signal, committing in the same flush', () => {
    const a = createSignal(0);
    const b = createSignal(0);
    const offA = effect(() => {
      const v = a.get();
      if (v > 0) b.set(v * 2);
    });
    const seen: number[] = [];
    const offB = effect(() => void seen.push(b.get()));
    batch(() => a.set(5));
    expect(b.peek()).toBe(10);
    expect(seen).toEqual([0, 10]);
    offA();
    offB();
  });

  it('throws instead of looping forever', () => {
    const a = createSignal(0);
    const off = effect(() => {
      a.set(a.get() + 1);
    });
    expect(() => flushSync()).toThrow(/did not settle/);
    off();
  });

  it('untracked() reads do not create dependencies', () => {
    const a = createSignal(0);
    const spy = vi.fn(() => {
      untracked(() => a.get());
    });
    const off = effect(spy);
    batch(() => a.set(1));
    expect(spy).toHaveBeenCalledTimes(1);
    off();
  });

  it('subscribe() works on computeds and only fires on real changes', () => {
    const a = createSignal(1);
    const big = computed(() => a.get() > 10);
    const spy = vi.fn();
    const off = big.subscribe(spy);
    batch(() => a.set(5));
    expect(spy).not.toHaveBeenCalled();
    batch(() => a.set(50));
    expect(spy).toHaveBeenCalledTimes(1);
    off();
    batch(() => a.set(1));
    expect(spy).toHaveBeenCalledTimes(1);
  });

  it('an effect error does not stop other effects; the flush rethrows it', () => {
    const a = createSignal(0);
    const seen: number[] = [];
    const off1 = effect(() => {
      if (a.get() === 1) throw new Error('bad effect');
    });
    const off2 = effect(() => void seen.push(a.get()));
    expect(() => batch(() => a.set(1))).toThrow('bad effect');
    expect(seen).toEqual([0, 1]);
    off1();
    off2();
  });
});

describe('is(): keyed selector', () => {
  it('re-runs only the observers whose comparison changes', () => {
    const selected = createSignal(1);
    const runs = [0, 0, 0, 0];
    const results: boolean[] = [];
    const disposers = [0, 1, 2, 3].map((k) =>
      effect(() => {
        runs[k]!++;
        results[k] = is(selected, k);
      }),
    );
    expect(results).toEqual([false, true, false, false]);
    selected.set(3);
    flushSync();
    expect(results).toEqual([false, false, false, true]);
    expect(runs).toEqual([1, 2, 1, 2]);
    selected.set(3);
    flushSync();
    expect(runs).toEqual([1, 2, 1, 2]);
    for (const d of disposers) d();
  });

  it('works through computeds, unsubscribed and subscribed', () => {
    const selected = createSignal('a');
    const isB = computed(() => is(selected, 'b'));
    expect(isB.peek()).toBe(false);
    selected.set('b');
    flushSync();
    expect(isB.peek()).toBe(true); // pulled, never subscribed
    let seen = false;
    const dispose = effect(() => void (seen = isB.get()));
    selected.set('c');
    flushSync();
    expect(seen).toBe(false);
    dispose();
  });

  it('follows === for NaN, plain values and computeds', () => {
    const n = createSignal(NaN);
    expect(is(n, NaN)).toBe(false);
    expect(is(5, 5)).toBe(true);
    const c = computed(() => 2);
    expect(is(c, 2)).toBe(true);
  });
});

describe('pick(): keyed projection', () => {
  it('re-runs only the observers whose entry changed', () => {
    const values = createSignal<Record<string, string>>({ a: '', b: '', c: '' });
    const runs: Record<string, number> = { a: 0, b: 0, c: 0 };
    const seen: Record<string, unknown> = {};
    const disposers = ['a', 'b', 'c'].map((k) =>
      effect(() => {
        runs[k]!++;
        seen[k] = pick(values, k);
      }),
    );
    values.set((v) => ({ ...v, b: 'x' }));
    flushSync();
    expect(seen).toEqual({ a: '', b: 'x', c: '' });
    expect(runs).toEqual({ a: 1, b: 2, c: 1 });
    for (const d of disposers) d();
  });

  it('throws like source[key] when the source is null, and reads plain values', () => {
    const s = createSignal<Record<string, number> | null>(null);
    expect(() => pick(s, 'x')).toThrow(TypeError);
    expect(pick({ x: 1 }, 'x')).toBe(1);
  });
});

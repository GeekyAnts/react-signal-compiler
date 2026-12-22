'use client';
// Loading and running an example in both builds.
import { startTransition, useEffect, useRef, useState, type ComponentType, type ReactNode } from 'react';
import { createRoot } from 'react-dom/client';
import { flushSync } from 'react-dom';
import { flushSync as flushSignals } from '@react-signal-compiler/react';
import { loaders, type ExampleModule, type TrackModule, type Variant } from '@/generated/registry';
import type { Step } from '@/lib/examples';
import { play, sweep } from '@/lib/steps';

export type { Variant };
export const VARIANTS: Variant[] = ['rc', 'signals'];
export const LABEL: Record<Variant, string> = { rc: 'React Compiler', signals: 'React Compiler + React Signal Compiler' };

export interface Build {
  module: ExampleModule;
  track: TrackModule;
}

/** Both builds of an example, loaded once `name` is given (null: not yet). */
export function useExample(name: string | null): Record<Variant, Build> | null {
  const [loaded, setLoaded] = useState<Record<Variant, Build> | null>(null);
  useEffect(() => {
    if (!name) return;
    let live = true;
    setLoaded(null);
    const load = loaders[name]!;
    Promise.all([load.rc(), load.signals()]).then(([[rcModule, rcTrack], [sigModule, sigTrack]]) => {
      if (live) setLoaded({ rc: { module: rcModule, track: rcTrack }, signals: { module: sigModule, track: sigTrack } });
    });
    return () => {
      live = false;
    };
  }, [name]);
  return loaded;
}

/** Calls onReady once everything inside it has mounted (a parent's effect runs after its children's). */
function $Ready({ onReady, children }: { onReady?: () => void; children: ReactNode }) {
  useEffect(() => {
    onReady?.();
  }, []);
  return children;
}

/**
 * Mount an example's App in its own React root, so each pane is isolated.
 * The first render is a transition, so React splits a large example into
 * short tasks instead of blocking the page while it loads.
 */
export function MountApp({ build, onElement, onMounted }: { build: Build; onElement?: (el: HTMLElement | null) => void; onMounted?: () => void }) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const App = (build.module.default ?? build.module.App) as ComponentType;
    const root = createRoot(ref.current!);
    startTransition(() => root.render(<$Ready onReady={onMounted}><App /></$Ready>));
    onElement?.(ref.current);
    return () => {
      onElement?.(null);
      setTimeout(() => root.unmount());
    };
  }, [build]);
  return <div ref={ref} />;
}

/**
 * Mount an example's plain React build (no compiler) out of sight, for a timed
 * test to compare against. Returns its element, its build and an unmount.
 */
export async function mountHidden(name: string, width: number): Promise<{ el: HTMLElement; build: Build; unmount: () => void }> {
  const [module, track] = await loaders[name]!.react();
  const el = document.createElement('div');
  el.setAttribute('aria-hidden', 'true');
  el.style.cssText = `position: fixed; left: -100000px; top: 0; width: ${width}px; visibility: hidden; pointer-events: none;`;
  document.body.appendChild(el);
  const App = (module.default ?? module.App) as ComponentType;
  const root = createRoot(el);
  flushSync(() => root.render(<App />));
  return {
    el,
    build: { module, track },
    unmount: () => {
      root.unmount();
      el.remove();
    },
  };
}

/** One interaction: the example's driver, or a DOM event on its pane. */
export function stepOnce(step: Step, build: Build, el: HTMLElement | null, i: number): void {
  if (step === 'driver') build.module.driver?.step?.(i);
  else if (el) (step === 'sweep' ? sweep : play)(el, i);
}

/** One interaction, forced to finish synchronously; returns milliseconds. */
export function timedStep(step: Step, build: Build, el: HTMLElement | null, i: number): number {
  const t0 = performance.now();
  flushSync(() => {
    stepOnce(step, build, el, i);
    flushSignals();
  });
  return performance.now() - t0;
}

/**
 * `n` interactions, each forced to finish synchronously, timed as one batch;
 * returns milliseconds per interaction. Timing the batch rather than each
 * step matters: pages that are not cross-origin isolated get a clock rounded
 * to about 100 µs, coarser than many single updates.
 */
export function timedBatch(step: Step, build: Build, el: HTMLElement | null, next: () => number, n: number): number {
  const t0 = performance.now();
  for (let k = 0; k < n; k++) {
    flushSync(() => {
      stepOnce(step, build, el, next());
      flushSignals();
    });
  }
  return (performance.now() - t0) / n;
}

/**
 * Re-renders since the example mounted (its first render excluded): call
 * `mounted` when it has, to start counting.
 */
export function useRerenders(build: Build | undefined): [number, () => void, () => void] {
  const [count, setCount] = useState(0);
  const base = useRef<number | null>(null);
  useEffect(() => {
    if (!build) return;
    base.current = null;
    setCount(0);
    let frame = 0;
    const off = build.track.onRender(() => {
      if (base.current === null || frame) return;
      frame = requestAnimationFrame(() => {
        frame = 0;
        setCount(build.track.snapshot().total - (base.current ?? 0));
      });
    });
    return () => {
      off();
      cancelAnimationFrame(frame);
    };
  }, [build]);
  const reset = () => {
    if (build) base.current = build.track.snapshot().total;
    setCount(0);
  };
  return [count, reset, reset];
}

export const fmtInt = (n: number) => n.toLocaleString('en-US');
export const fmtMs = (ms: number | null) =>
  ms == null ? '–' : ms < 0.01 ? `${(ms * 1000).toFixed(1)} µs` : ms < 1 ? `${Math.round(ms * 1000)} µs` : `${ms.toFixed(2)} ms`;

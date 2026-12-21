'use client';
// Loading and running an example in both builds.
import { useEffect, useRef, useState, type ComponentType } from 'react';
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

/** Both builds of an example, loaded on demand. */
export function useExample(name: string): Record<Variant, Build> | null {
  const [loaded, setLoaded] = useState<Record<Variant, Build> | null>(null);
  useEffect(() => {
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

/** Mount an example's App in its own React root, so each pane is isolated. */
export function MountApp({ build, onElement }: { build: Build; onElement?: (el: HTMLElement | null) => void }) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const App = (build.module.default ?? build.module.App) as ComponentType;
    const root = createRoot(ref.current!);
    root.render(<App />);
    onElement?.(ref.current);
    return () => {
      onElement?.(null);
      setTimeout(() => root.unmount());
    };
  }, [build]);
  return <div ref={ref} />;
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

/** Re-renders since the example appeared (its first render excluded). */
export function useRerenders(build: Build | undefined): [number, () => void] {
  const [count, setCount] = useState(0);
  const base = useRef<number | null>(null);
  useEffect(() => {
    if (!build) return;
    base.current = null;
    setCount(0);
    let frame = 0;
    const settle = setTimeout(() => (base.current = build.track.snapshot().total), 150);
    const off = build.track.onRender(() => {
      if (base.current === null || frame) return;
      frame = requestAnimationFrame(() => {
        frame = 0;
        setCount(build.track.snapshot().total - (base.current ?? 0));
      });
    });
    return () => {
      off();
      clearTimeout(settle);
      cancelAnimationFrame(frame);
    };
  }, [build]);
  const reset = () => {
    if (build) base.current = build.track.snapshot().total;
    setCount(0);
  };
  return [count, reset];
}

export const fmtInt = (n: number) => n.toLocaleString('en-US');
export const fmtMs = (ms: number | null) => (ms == null ? '–' : ms < 1 ? `${Math.round(ms * 1000)} µs` : `${ms.toFixed(2)} ms`);

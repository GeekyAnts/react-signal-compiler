// Run a demo compiled two ways, side by side, with live render counts.
import { useEffect, useRef, useState, type ComponentType } from 'react';
import { createRoot } from 'react-dom/client';

type DemoModule = { default: ComponentType };
type TrackModule = { renders(demo: string): number; onRender(l: () => void): () => void };
type Variant = 'rc' | 'signals';

const modules: Record<Variant, Record<string, DemoModule>> = {
  rc: import.meta.glob<DemoModule>('./demos/*.tsx', { query: { variant: 'rc' }, eager: true }),
  signals: import.meta.glob<DemoModule>('./demos/*.tsx', { query: { variant: 'signals' }, eager: true }),
};
const trackers: Record<Variant, TrackModule> = {
  rc: Object.values(import.meta.glob<TrackModule>('./demos/track.ts', { query: { variant: 'rc' }, eager: true }))[0]!,
  signals: Object.values(import.meta.glob<TrackModule>('./demos/track.ts', { query: { variant: 'signals' }, eager: true }))[0]!,
};

const LABEL: Record<Variant, string> = { rc: 'React Compiler', signals: 'React Compiler + React Signal Compiler' };

/** Re-renders of this variant's components since the demo appeared (mount renders excluded). */
function useRenderCount(variant: Variant, name: string): [number, () => void] {
  const [count, setCount] = useState(0);
  const base = useRef<number | null>(null);
  useEffect(() => {
    const t = trackers[variant];
    let frame = 0;
    const settle = setTimeout(() => (base.current = t.renders(name)), 150);
    const off = t.onRender(() => {
      if (base.current === null || frame) return;
      frame = requestAnimationFrame(() => {
        frame = 0;
        setCount(t.renders(name) - (base.current ?? 0));
      });
    });
    return () => {
      off();
      clearTimeout(settle);
      cancelAnimationFrame(frame);
    };
  }, [variant, name]);
  const reset = () => {
    base.current = trackers[variant].renders(name);
    setCount(0);
  };
  return [count, reset];
}

function Pane({ variant, name, onReady }: { variant: Variant; name: string; onReady: (v: Variant, el: HTMLElement | null) => void }) {
  const host = useRef<HTMLDivElement>(null);
  const [count, reset] = useRenderCount(variant, name);
  useEffect(() => {
    const el = host.current!;
    const root = createRoot(el);
    const App = modules[variant][`./demos/${name}.tsx`]!.default;
    root.render(<App />);
    onReady(variant, el);
    return () => {
      onReady(variant, null);
      setTimeout(() => root.unmount());
    };
  }, [variant, name]);
  return (
    <div className={variant === 'signals' ? 'pane ours' : 'pane'}>
      <div className="pane-head">
        <span>{LABEL[variant]}</span>
        <button type="button" className={count === 0 ? 'count zero' : 'count'} onClick={reset} title="Reset">
          <b>{count.toLocaleString('en-US')}</b> re-render{count === 1 ? '' : 's'}
        </button>
      </div>
      <div className="pane-body" ref={host} />
    </div>
  );
}

/**
 * Both builds of a demo, and a Play button that performs the same
 * interactions in each: `step(el, i)` acts on one pane's DOM.
 */
export function SideBySide({ name, step, steps = 120, interval = 50, playLabel }: { name: string; step: (el: HTMLElement, i: number) => void; steps?: number; interval?: number; playLabel: string }) {
  const panes = useRef<Partial<Record<Variant, HTMLElement>>>({});
  const [playing, setPlaying] = useState(false);
  const onReady = (v: Variant, el: HTMLElement | null) => {
    if (el) panes.current[v] = el;
    else delete panes.current[v];
  };
  useEffect(() => {
    if (!playing) return;
    let i = 0;
    const id = setInterval(() => {
      for (const el of Object.values(panes.current)) if (el) step(el, i);
      if (++i >= steps) setPlaying(false);
    }, interval);
    return () => clearInterval(id);
  }, [playing]);
  return (
    <div className="sidebyside">
      <div className="panes">
        <Pane variant="rc" name={name} onReady={onReady} />
        <Pane variant="signals" name={name} onReady={onReady} />
      </div>
      <button type="button" className="play" aria-pressed={playing} onClick={() => setPlaying(!playing)}>
        {playing ? 'Stop' : playLabel}
      </button>
    </div>
  );
}

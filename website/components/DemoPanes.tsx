'use client';
// The landing page's demos: both builds side by side, re-render counts, and a
// button that performs the same interactions in each.
import { useEffect, useRef, useState } from 'react';
import type { Step } from '@/lib/examples';
import { LABEL, MountApp, VARIANTS, fmtInt, stepOnce, useExample, useRerenders, type Build, type Variant } from './run';

function Pane({ variant, build, onElement }: { variant: Variant; build: Build | undefined; onElement: (el: HTMLElement | null) => void }) {
  const [count, reset] = useRerenders(build);
  return (
    <div className={variant === 'signals' ? 'pane ours' : 'pane'}>
      <div className="pane-head">
        <span>{LABEL[variant]}</span>
        <button type="button" className={count === 0 ? 'count zero' : 'count'} onClick={reset} title="Reset the count">
          <b>{fmtInt(count)}</b> re-render{count === 1 ? '' : 's'}
        </button>
      </div>
      <div className="pane-body">{build ? <MountApp build={build} onElement={onElement} /> : <p className="loading">Loading…</p>}</div>
    </div>
  );
}

export function DemoPanes({ name, step, steps, interval, playLabel }: { name: string; step: Step; steps: number; interval: number; playLabel: string }) {
  const builds = useExample(name);
  const els = useRef<Partial<Record<Variant, HTMLElement | null>>>({});
  const [playing, setPlaying] = useState(false);
  useEffect(() => {
    if (!playing || !builds) return;
    let i = 0;
    const id = setInterval(() => {
      for (const v of VARIANTS) stepOnce(step, builds[v], els.current[v] ?? null, i);
      if (++i >= steps) setPlaying(false);
    }, interval);
    return () => clearInterval(id);
  }, [playing, builds]);
  return (
    <div className="sidebyside">
      <div className="panes">
        {VARIANTS.map((v) => (
          <Pane key={v} variant={v} build={builds?.[v]} onElement={(el) => (els.current[v] = el)} />
        ))}
      </div>
      <button type="button" className="play" aria-pressed={playing} disabled={!builds} onClick={() => setPlaying(!playing)}>
        {playing ? 'Stop' : playLabel}
      </button>
    </div>
  );
}

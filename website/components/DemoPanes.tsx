'use client';
// The landing page's live demos: both builds side by side, re-render counts,
// render highlights, and a button that performs the same interactions in each.
import { useEffect, useRef, useState, type ReactNode } from 'react';
import type { Step } from '@/lib/examples';
import { renderedIn, watchWrites } from '@/lib/highlights';
import { HighlightToggle } from './RenderHighlights';
import { MountApp, VARIANTS, fmtInt, stepOnce, useExample, useRerenders, type Build, type Variant } from './run';

export const PANE_LABEL: Record<Variant, string> = { rc: 'React Compiler', signals: 'With React Signal Compiler' };

/** One build's pane: a header with its counters, and the running example. */
export function Pane({ variant, build, onElement, children, scroll }: { variant: Variant; build: Build | undefined; onElement: (el: HTMLElement | null) => void; children?: ReactNode; scroll?: boolean }) {
  const [count, reset] = useRerenders(build);
  const body = useRef<HTMLDivElement>(null);
  // The signal build's DOM writes are highlighted too (no render causes them).
  useEffect(() => (variant === 'signals' ? watchWrites(body.current!) : undefined), [variant]);
  // Highlight what rendered, after each render this build reports.
  useEffect(() => build?.track.onRender(() => renderedIn(body.current)), [build]);
  return (
    <div className={variant === 'signals' ? 'pane ours' : 'pane'}>
      <div className="pane-head">
        <span className="name"><i />{PANE_LABEL[variant]}</span>
        <span style={{ display: 'inline-flex', gap: 14 }}>
          {children}
          <button type="button" className={count === 0 ? 'metric zero' : 'metric hot'} onClick={reset} title="Reset the count">
            <b>{fmtInt(count)}</b> re-render{count === 1 ? '' : 's'}
          </button>
        </span>
      </div>
      <div ref={body} className={scroll ? 'pane-body scroll' : 'pane-body'} data-highlight="" data-writes={variant === 'signals' ? '' : undefined}>
        {build ? <MountApp build={build} onElement={onElement} /> : <p className="loading">Loading…</p>}
      </div>
    </div>
  );
}

export function DemoPanes({ name, step, steps, interval, playLabel, title, sourceHtml, frame = 'stage' }: {
  name: string;
  step: Step;
  steps: number;
  interval: number;
  playLabel: string;
  title: ReactNode;
  sourceHtml?: string;
  frame?: 'window' | 'stage';
}) {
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
    <div className={frame} data-demo={name}>
      <div className={frame === 'window' ? 'window-bar' : 'stage-bar'}>
        <span className="title">{title}</span>
        <span className="spacer" />
        <HighlightToggle />
        <button type="button" className="btn sm" aria-pressed={playing} disabled={!builds} onClick={() => setPlaying(!playing)}>
          {playing ? 'Stop simulating' : playLabel}
        </button>
      </div>
      <div className={frame === 'window' ? 'window-body' : 'stage-body'}>
        {sourceHtml && (
          <div className="source">
            <pre dangerouslySetInnerHTML={{ __html: sourceHtml }} />
          </div>
        )}
        {VARIANTS.map((v) => (
          <Pane key={v} variant={v} build={builds?.[v]} onElement={(el) => (els.current[v] = el)} />
        ))}
      </div>
    </div>
  );
}

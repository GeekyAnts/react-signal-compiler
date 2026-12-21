'use client';
// The landing page's live demos: both builds side by side, re-render counts,
// render highlights, and a button that performs the same interactions in each.
import { useEffect, useRef, useState, type ReactNode } from 'react';
import type { Step } from '@/lib/examples';
import { renderedIn, watchWrites } from '@/lib/highlights';
import { FrameStatsLine, RunModePicker, runs, useFrameStats, type RunMode } from './FrameStats';
import { HighlightToggle, useHighlights } from './RenderHighlights';
import { MountApp, VARIANTS, fmtInt, stepOnce, useExample, useRerenders, type Build, type Variant } from './run';

export const PANE_LABEL: Record<Variant, string> = { rc: 'React Compiler', signals: 'With React Signal Compiler' };

/**
 * Whether both builds have mounted. Examples mount as transitions and set up
 * their drivers in effects, so simulating before then would skip steps in
 * one build and leave the two panes in different states.
 */
export function useBothMounted(builds: unknown): [boolean, (v: Variant) => void] {
  const [done, setDone] = useState<ReadonlySet<Variant>>(new Set());
  useEffect(() => setDone(new Set()), [builds]);
  return [done.size === VARIANTS.length, (v) => setDone((d) => new Set(d).add(v))];
}

/** One build's pane: a header with its counters, and the running example. */
export function Pane({ variant, build, onElement, onMounted, children, scroll, minHeight }: { variant: Variant; build: Build | undefined; onElement: (el: HTMLElement | null) => void; onMounted?: () => void; children?: ReactNode; scroll?: boolean; minHeight?: number }) {
  const [count, reset, mounted] = useRerenders(build);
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
      <div ref={body} className={scroll ? 'pane-body scroll' : 'pane-body'} style={minHeight ? { minHeight } : undefined} data-highlight="" data-writes={variant === 'signals' ? '' : undefined}>
        {build ? <MountApp build={build} onElement={onElement} onMounted={() => { mounted(); onMounted?.(); }} /> : <p className="loading">Loading…</p>}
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
  // Load and mount only when the demo comes near the screen: three demos at
  // once, two of them 1,822 components each, blocked the page while it loaded.
  const box = useRef<HTMLDivElement>(null);
  const [near, setNear] = useState(false);
  useEffect(() => {
    const io = new IntersectionObserver((entries) => entries.some((e) => e.isIntersecting) && setNear(true), { rootMargin: '400px 0px' });
    io.observe(box.current!);
    return () => io.disconnect();
  }, []);
  const builds = useExample(near ? name : null);
  const [ready, mountedOne] = useBothMounted(builds);
  const els = useRef<Partial<Record<Variant, HTMLElement | null>>>({});
  const [playing, setPlaying] = useState(false);
  const [mode, setMode] = useState<RunMode>('both');
  const [highlighting] = useHighlights();
  const stats = useFrameStats(playing, mode);
  useEffect(() => {
    if (!playing || !builds) return;
    let i = 0;
    const id = setInterval(() => {
      for (const v of VARIANTS) if (runs(mode, v)) stepOnce(step, builds[v], els.current[v] ?? null, i);
      if (++i >= steps) setPlaying(false);
    }, interval);
    return () => clearInterval(id);
  }, [playing, builds, mode]);
  return (
    <div ref={box} className={frame} data-demo={name}>
      <div className={frame === 'window' ? 'window-bar' : 'stage-bar'}>
        <span className="title">{title}</span>
        <span className="spacer" />
        <HighlightToggle />
        <RunModePicker mode={mode} onChange={setMode} disabled={playing} />
        <button type="button" className="btn sm" aria-pressed={playing} disabled={!ready} onClick={() => setPlaying(!playing)}>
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
          <Pane key={v} variant={v} build={builds?.[v]} onElement={(el) => (els.current[v] = el)} onMounted={() => mountedOne(v)} />
        ))}
      </div>
      <FrameStatsLine live={stats.live} last={stats.last} mode={mode} highlighting={highlighting} />
    </div>
  );
}

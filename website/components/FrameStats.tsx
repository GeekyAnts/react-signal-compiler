'use client';
// Which builds a simulation drives, and what it did to the page: frame rate,
// the longest frame, and the JavaScript heap. Both builds share one page and
// one main thread, so these are page-wide numbers: run one build at a time to
// see what that build costs.
import { useEffect, useRef, useState } from 'react';
import type { Variant } from './run';

export type RunMode = 'both' | Variant;

const MODE_LABEL: Record<RunMode, string> = { both: 'Both', rc: 'React Compiler', signals: 'Signal Compiler' };
const MODE_LONG: Record<RunMode, string> = { both: 'Both builds', rc: 'React Compiler alone', signals: 'With React Signal Compiler' };

export const runs = (mode: RunMode, v: Variant) => mode === 'both' || mode === v;

/** Choose which builds the simulation drives. */
export function RunModePicker({ mode, onChange, disabled }: { mode: RunMode; onChange: (m: RunMode) => void; disabled?: boolean }) {
  return (
    <span className="run-mode" role="radiogroup" aria-label="Run the simulation in">
      <span className="run-mode-label">Run in</span>
      {(['both', 'rc', 'signals'] as RunMode[]).map((m) => (
        <button key={m} type="button" role="radio" aria-checked={mode === m} disabled={disabled} className={mode === m ? 'on' : undefined} onClick={() => onChange(m)}>
          {MODE_LABEL[m]}
        </button>
      ))}
    </span>
  );
}

interface Stats {
  /** Frames per second over the last second. */
  fps: number;
  /** Average frames per second over the whole run. */
  avgFps: number;
  /** The longest frame of the run, in milliseconds. */
  worst: number;
  /** JavaScript heap in megabytes (Chrome only). */
  heap: number | null;
}

const heapMB = () => {
  const memory = (performance as unknown as { memory?: { usedJSHeapSize: number } }).memory;
  return memory ? memory.usedJSHeapSize / 1048576 : null;
};

/** Live frame statistics while `active`, and the last result for each run mode. */
export function useFrameStats(active: boolean, mode: RunMode): { live: Stats | null; last: Partial<Record<RunMode, Stats>> } {
  const [live, setLive] = useState<Stats | null>(null);
  const [last, setLast] = useState<Partial<Record<RunMode, Stats>>>({});
  const liveRef = useRef<Stats | null>(null);
  useEffect(() => {
    if (!active) return;
    let frame = 0;
    let prev = performance.now();
    const runStart = prev;
    let windowStart = prev;
    let windowFrames = 0;
    let runFrames = 0;
    let worst = 0;
    const loop = (t: number) => {
      worst = Math.max(worst, t - prev);
      prev = t;
      windowFrames++;
      runFrames++;
      frame = requestAnimationFrame(loop);
    };
    frame = requestAnimationFrame(loop);
    const id = setInterval(() => {
      const now = performance.now();
      const stats = { fps: (windowFrames * 1000) / (now - windowStart), avgFps: (runFrames * 1000) / (now - runStart), worst, heap: heapMB() };
      windowStart = now;
      windowFrames = 0;
      liveRef.current = stats;
      setLive(stats);
    }, 1000);
    return () => {
      cancelAnimationFrame(frame);
      clearInterval(id);
      const result = liveRef.current;
      if (result) setLast((l) => ({ ...l, [mode]: result }));
      liveRef.current = null;
      setLive(null);
    };
  }, [active, mode]);
  return { live, last };
}

const fmt = (s: Stats) => `${Math.round(s.avgFps)} fps, longest frame ${Math.round(s.worst)} ms${s.heap ? `, heap ${s.heap.toFixed(0)} MB` : ''}`;

/** One line under the panes: live numbers while running, then each mode's last run. */
export function FrameStatsLine({ live, last, mode, highlighting }: { live: Stats | null; last: Partial<Record<RunMode, Stats>>; mode: RunMode; highlighting: boolean }) {
  const done = (['both', 'rc', 'signals'] as RunMode[]).filter((m) => last[m]);
  if (!live && !done.length) return null;
  return (
    <div className="frame-stats" aria-live="polite">
      {live ? (
        <span className="now">
          <b>{MODE_LONG[mode]}</b> {Math.round(live.fps)} fps now, longest frame {Math.round(live.worst)} ms
          {live.heap ? `, JS heap ${live.heap.toFixed(0)} MB` : ''}
        </span>
      ) : (
        done.map((m) => (
          <span key={m}>
            <b>{MODE_LONG[m]}</b> {fmt(last[m]!)}
          </span>
        ))
      )}
      <small>
        Whole page, one main thread: run one build at a time to compare.{highlighting ? ' Highlights add their own cost.' : ''}
        {live?.heap === null || (!live && done.every((m) => last[m]!.heap === null)) ? ' Heap size is reported by Chrome only.' : ''}
      </small>
    </div>
  );
}

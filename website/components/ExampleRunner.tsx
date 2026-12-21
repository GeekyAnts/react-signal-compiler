'use client';
// Both builds of an example side by side, with live counters, render
// highlights, streaming and a timed test.
import { useEffect, useRef, useState } from 'react';
import type { Step } from '@/lib/examples';
import { pauseHighlights } from '@/lib/highlights';
import { Pane, useBothMounted } from './DemoPanes';
import { FrameStatsLine, RunModePicker, runs, useFrameStats, type RunMode } from './FrameStats';
import { HighlightToggle, useHighlights } from './RenderHighlights';
import { VARIANTS, fmtInt, fmtMs, mountHidden, stepOnce, timedBatch, timedStep, useExample, type Build, type Variant } from './run';

type Timed = 'react' | Variant;

/** "2.10× less" or "1.30× more": JavaScript of the baseline over ours. */
function compare(base: number, ours: number): [string, string] {
  const x = base / ours;
  const text = x >= 1 ? `${x.toFixed(2)}× less` : `${(1 / x).toFixed(2)}× more`;
  return [text, x >= 1.1 ? 'win' : x <= 0.9 ? 'loss' : ''];
}

const idle = () => new Promise<void>((r) => ('requestIdleCallback' in window ? requestIdleCallback(() => r(), { timeout: 500 }) : setTimeout(r, 50)));
const mean = (xs: number[]) => (xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : null);

export function ExampleRunner({ name, step, height }: { name: string; step: Step; height?: number }) {
  const builds = useExample(name);
  const [ready, mountedOne] = useBothMounted(builds);
  const els = useRef<Partial<Record<Variant, HTMLElement | null>>>({});
  const samples = useRef<Record<Variant, number[]>>({ rc: [], signals: [] });
  // Each build gets its own sequence of steps, so both end in the same state.
  const ticks = useRef<Record<Variant, number>>({ rc: 0, signals: 0 });
  const [ms, setMs] = useState<Record<Variant, number | null>>({ rc: null, signals: null });
  const [streaming, setStreaming] = useState(false);
  const [running, setRunning] = useState(false);
  const [result, setResult] = useState<(Record<Timed, number> & { n: number }) | null>(null);
  // With highlights on, streaming is for watching; with them off, it also times each update.
  const [highlighting] = useHighlights();
  const [mode, setMode] = useState<RunMode>('both');
  const stats = useFrameStats(streaming, mode);

  useEffect(() => {
    if (!streaming || !builds) return;
    let frame = 0;
    if (highlighting) setMs({ rc: null, signals: null });
    const loop = () => {
      for (const v of VARIANTS) {
        if (!runs(mode, v)) continue;
        if (highlighting) {
          stepOnce(step, builds[v], els.current[v] ?? null, ticks.current[v]++);
          continue;
        }
        const list = samples.current[v];
        list.push(timedStep(step, builds[v], els.current[v] ?? null, ticks.current[v]++));
        if (list.length > 90) list.shift();
      }
      frame = requestAnimationFrame(loop);
    };
    frame = requestAnimationFrame(loop);
    const id = highlighting ? 0 : setInterval(() => setMs({ rc: mean(samples.current.rc), signals: mean(samples.current.signals) }), 250);
    return () => {
      cancelAnimationFrame(frame);
      clearInterval(id);
    };
  }, [streaming, builds, highlighting, mode]);

  const runTimed = async () => {
    if (!builds) return;
    setStreaming(false);
    setRunning(true);
    setResult(null);
    // Let the re-render counters take their starting point first, and keep
    // highlighting out of the measurement.
    // Plain React (no compiler) runs in a hidden copy, as wide as a pane.
    const plain = await mountHidden(name, els.current.rc?.clientWidth ?? 480);
    await new Promise((r) => setTimeout(r, 200));
    await idle();
    pauseHighlights(true);
    const target: Record<Timed, [Build, HTMLElement | null]> = {
      react: [plain.build, plain.el],
      rc: [builds.rc, els.current.rc ?? null],
      signals: [builds.signals, els.current.signals ?? null],
    };
    const tick: Record<Timed, () => number> = { react: (() => { let i = 0; return () => i++; })(), rc: () => ticks.current.rc++, signals: () => ticks.current.signals++ };
    const order: Timed[] = ['react', 'rc', 'signals'];
    const runs: Record<Timed, number[]> = { react: [], rc: [], signals: [] };
    let n = 150;
    try {
      // Warm up, then size the rounds so the fastest build runs for at least
      // 20 ms of each: long enough for a coarse clock. Every build runs the
      // same number of updates, so the two panes end in the same state.
      for (const v of order) timedBatch(step, target[v][0], target[v][1], tick[v], 30);
      let fastest = Infinity;
      for (const v of order) fastest = Math.min(fastest, timedBatch(step, target[v][0], target[v][1], tick[v], 100));
      n = Math.min(5000, Math.max(150, Math.ceil(20 / Math.max(fastest, 0.004))));
      for (let round = 0; round < 6; round++) {
        // Rotate the order each round, so no build always goes first.
        for (const v of [...order.slice(round % 3), ...order.slice(0, round % 3)]) {
          const [build, el] = target[v];
          runs[v].push(timedBatch(step, build, el, tick[v], n));
          await idle();
        }
      }
    } finally {
      pauseHighlights(false);
      plain.unmount();
    }
    // Interference (garbage collection, the browser's own work) only ever adds time: keep each build's best round.
    setResult({ react: Math.min(...runs.react), rc: Math.min(...runs.rc), signals: Math.min(...runs.signals), n });
    setRunning(false);
  };

  const [vsRc, vsRcClass] = result ? compare(result.rc, result.signals) : ['', ''];
  const [vsReact, vsReactClass] = result ? compare(result.react, result.signals) : ['', ''];
  return (
    <section className="runner" aria-label="Both builds, running">
      <div className="stage-bar">
        <span className="title">Interact with either build, or simulate updates in both</span>
        <span className="spacer" />
        <HighlightToggle />
        <RunModePicker mode={mode} onChange={setMode} disabled={streaming || running} />
        <button type="button" className="btn sm" aria-pressed={streaming} disabled={!ready} onClick={() => setStreaming(!streaming)}>
          {streaming ? 'Stop simulating' : 'Simulate updates'}
        </button>
        <button type="button" className="btn sm" disabled={!ready || running} onClick={runTimed}>
          {running ? 'Timing…' : 'Simulate and time'}
        </button>
      </div>
      <div className="runner-panes">
        {VARIANTS.map((v) => (
          <Pane key={v} variant={v} build={builds?.[v]} scroll minHeight={height} onElement={(el) => (els.current[v] = el)} onMounted={() => mountedOne(v)}>
            <span className="metric" title={highlighting ? 'Turn highlights off to time updates while streaming' : undefined}>
              <b>{fmtMs(ms[v])}</b> per update
            </span>
          </Pane>
        ))}
      </div>
      <FrameStatsLine live={stats.live} last={stats.last} mode={mode} highlighting={highlighting} />
      {result && (
        <div className="result">
          <div className="result-figures">
            <div>
              <b className={vsRcClass}>{vsRc} JavaScript per update</b>
              <small>than React Compiler alone ({fmtMs(result.rc)} → {fmtMs(result.signals)})</small>
            </div>
            <div>
              <b className={vsReactClass}>{vsReact}</b>
              <small>than plain React ({fmtMs(result.react)} → {fmtMs(result.signals)})</small>
            </div>
          </div>
          <span>
            Best of six rounds of {fmtInt(result.n)} updates per build in your browser, each finished synchronously: script and DOM
            writes, no layout or paint. Plain React, with no compiler, runs in a hidden copy while timing. Highlights pause while
            timing.
          </span>
        </div>
      )}
    </section>
  );
}

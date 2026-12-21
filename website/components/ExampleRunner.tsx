'use client';
// Both builds of an example side by side, with live counters, render
// highlights, streaming and a timed test.
import { useEffect, useRef, useState } from 'react';
import type { Step } from '@/lib/examples';
import { pauseHighlights } from '@/lib/highlights';
import { Pane } from './DemoPanes';
import { HighlightToggle, useHighlights } from './RenderHighlights';
import { VARIANTS, fmtMs, stepOnce, timedStep, useExample, type Variant } from './run';

const idle = () => new Promise<void>((r) => ('requestIdleCallback' in window ? requestIdleCallback(() => r(), { timeout: 500 }) : setTimeout(r, 50)));
const mean = (xs: number[]) => (xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : null);

export function ExampleRunner({ name, step }: { name: string; step: Step }) {
  const builds = useExample(name);
  const els = useRef<Partial<Record<Variant, HTMLElement | null>>>({});
  const samples = useRef<Record<Variant, number[]>>({ rc: [], signals: [] });
  // Each build gets its own sequence of steps, so both end in the same state.
  const ticks = useRef<Record<Variant, number>>({ rc: 0, signals: 0 });
  const [ms, setMs] = useState<Record<Variant, number | null>>({ rc: null, signals: null });
  const [streaming, setStreaming] = useState(false);
  const [running, setRunning] = useState(false);
  const [result, setResult] = useState<Record<Variant, number> | null>(null);
  // With highlights on, streaming is for watching; with them off, it also times each update.
  const [highlighting] = useHighlights();

  useEffect(() => {
    if (!streaming || !builds) return;
    let frame = 0;
    if (highlighting) setMs({ rc: null, signals: null });
    const loop = () => {
      for (const v of VARIANTS) {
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
  }, [streaming, builds, highlighting]);

  const runTimed = async () => {
    if (!builds) return;
    setStreaming(false);
    setRunning(true);
    setResult(null);
    // Let the re-render counters take their starting point first, and keep
    // highlighting out of the measurement.
    await new Promise((r) => setTimeout(r, 200));
    await idle();
    pauseHighlights(true);
    const runs: Record<Variant, number[]> = { rc: [], signals: [] };
    for (let round = 0; round < 5; round++) {
      for (const v of round % 2 ? (['signals', 'rc'] as Variant[]) : VARIANTS) {
        const el = els.current[v] ?? null;
        for (let w = 0; w < 10; w++) timedStep(step, builds[v], el, ticks.current[v]++);
        let total = 0;
        for (let k = 0; k < 150; k++) total += timedStep(step, builds[v], el, ticks.current[v]++);
        runs[v].push(total / 150);
        await idle();
      }
    }
    pauseHighlights(false);
    // Interference (garbage collection, the browser's own work) only ever adds time: keep each build's best round.
    setResult({ rc: Math.min(...runs.rc), signals: Math.min(...runs.signals) });
    setRunning(false);
  };

  const ratio = result ? result.rc / result.signals : 1;
  return (
    <section className="runner" aria-label="Both builds, running">
      <div className="stage-bar">
        <span className="title">Interact with either build, or drive both</span>
        <span className="spacer" />
        <HighlightToggle />
        <button type="button" className="btn sm" aria-pressed={streaming} disabled={!builds} onClick={() => setStreaming(!streaming)}>
          {streaming ? 'Stop' : 'Stream updates'}
        </button>
        <button type="button" className="btn sm" disabled={!builds || running} onClick={runTimed}>
          {running ? 'Running…' : 'Timed test'}
        </button>
      </div>
      <div className="runner-panes">
        {VARIANTS.map((v) => (
          <Pane key={v} variant={v} build={builds?.[v]} scroll onElement={(el) => (els.current[v] = el)}>
            <span className="metric" title={highlighting ? 'Turn highlights off to time updates while streaming' : undefined}>
              <b>{fmtMs(ms[v])}</b> per update
            </span>
          </Pane>
        ))}
      </div>
      {result && (
        <div className="result">
          <b className={ratio >= 1.1 ? 'win' : ratio <= 0.9 ? 'loss' : ''}>
            {ratio >= 1 ? `${ratio.toFixed(2)}× less JavaScript per update` : `${(1 / ratio).toFixed(2)}× more JavaScript per update`}
          </b>
          <span>
            {fmtMs(result.rc)} with React Compiler alone, {fmtMs(result.signals)} with React Signal Compiler. Best of five rounds of
            150 updates in your browser, each finished synchronously: script and DOM writes, no layout or paint. Highlights pause
            while timing.
          </span>
        </div>
      )}
    </section>
  );
}

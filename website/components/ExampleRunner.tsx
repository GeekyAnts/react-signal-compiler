'use client';
// Both builds of an example side by side, with live stats, streaming and a timed test.
import { useEffect, useRef, useState } from 'react';
import type { Step } from '@/lib/examples';
import { LABEL, MountApp, VARIANTS, fmtInt, fmtMs, timedStep, useExample, useRerenders, type Build, type Variant } from './run';

function Pane({ variant, build, ms, onElement }: { variant: Variant; build: Build | undefined; ms: number | null; onElement: (el: HTMLElement | null) => void }) {
  const [count, reset] = useRerenders(build);
  return (
    <div className={variant === 'signals' ? 'pane ours' : 'pane'}>
      <div className="pane-head">
        <span>{LABEL[variant]}</span>
      </div>
      <div className="pane-stats">
        <button type="button" className={count === 0 ? 'stat zero' : 'stat'} onClick={reset} title="Reset the count">
          <b>{fmtInt(count)}</b>
          <span>re-renders</span>
        </button>
        <div className="stat">
          <b>{fmtMs(ms)}</b>
          <span>JS per update</span>
        </div>
      </div>
      <div className="pane-body scroll">{build ? <MountApp build={build} onElement={onElement} /> : <p className="loading">Loading…</p>}</div>
    </div>
  );
}

const median = (xs: number[]) => [...xs].sort((a, b) => a - b)[Math.floor(xs.length / 2)]!;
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

  useEffect(() => {
    if (!streaming || !builds) return;
    let frame = 0;
    const loop = () => {
      for (const v of VARIANTS) {
        const list = samples.current[v];
        list.push(timedStep(step, builds[v], els.current[v] ?? null, ticks.current[v]++));
        if (list.length > 90) list.shift();
      }
      frame = requestAnimationFrame(loop);
    };
    frame = requestAnimationFrame(loop);
    const id = setInterval(() => setMs({ rc: mean(samples.current.rc), signals: mean(samples.current.signals) }), 250);
    return () => {
      cancelAnimationFrame(frame);
      clearInterval(id);
    };
  }, [streaming, builds]);

  const runTimed = async () => {
    if (!builds) return;
    setStreaming(false);
    setRunning(true);
    setResult(null);
    // Let the re-render counters take their starting point first.
    await new Promise((r) => setTimeout(r, 200));
    const runs: Record<Variant, number[]> = { rc: [], signals: [] };
    for (let round = 0; round < 3; round++) {
      for (const v of round % 2 ? (['signals', 'rc'] as Variant[]) : VARIANTS) {
        const el = els.current[v] ?? null;
        for (let w = 0; w < 10; w++) timedStep(step, builds[v], el, ticks.current[v]++);
        let total = 0;
        for (let k = 0; k < 150; k++) total += timedStep(step, builds[v], el, ticks.current[v]++);
        runs[v].push(total / 150);
        await new Promise((r) => setTimeout(r, 0));
      }
    }
    setResult({ rc: median(runs.rc), signals: median(runs.signals) });
    setRunning(false);
  };

  const ratio = result ? result.rc / result.signals : 1;
  return (
    <section className="runner">
      <div className="toolbar">
        <button type="button" className="button primary compact" aria-pressed={streaming} disabled={!builds} onClick={() => setStreaming(!streaming)}>
          {streaming ? 'Stop' : 'Stream updates'}
        </button>
        <button type="button" className="button compact" disabled={!builds || running} onClick={runTimed}>
          {running ? 'Running…' : 'Run a timed test'}
        </button>
      </div>
      <div className="runner-panes">
        {VARIANTS.map((v) => (
          <Pane key={v} variant={v} build={builds?.[v]} ms={ms[v]} onElement={(el) => (els.current[v] = el)} />
        ))}
      </div>
      {result && (
        <div className="result">
          <b className={ratio >= 1.1 ? 'win' : ratio <= 0.9 ? 'loss' : ''}>
            {ratio >= 1 ? `${ratio.toFixed(2)}× less JavaScript` : `${(1 / ratio).toFixed(2)}× more JavaScript`} per update, in your browser
          </b>
          <span>
            {fmtMs(result.rc)} with React Compiler alone, {fmtMs(result.signals)} with {LABEL.signals.replace('React Compiler + ', '')}. Median of three
            runs of 150 updates, each forced to finish synchronously, so the time is script and DOM writes without layout or paint.
          </span>
        </div>
      )}
    </section>
  );
}

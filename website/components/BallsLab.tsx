'use client';
// The balls test. Every ball moves on every frame, so the builds run one at a
// time on one stage: side by side they would share the main thread and drag
// each other down. Change the number of balls, watch the frame rate, find
// each build's limit, or time them like every other example.
import { useEffect, useRef, useState } from 'react';
import { flushSync } from 'react-dom';
import { flushSync as flushSignals } from '@react-signal-compiler/react';
import { loaders, type BuildName } from '@/generated/registry';
import { Figure, type Measured } from './ExampleRunner';
import { MountApp, fmtInt, fmtMs, timedBatch, type Build } from './run';

const BUILDS: BuildName[] = ['react', 'rc', 'signals'];
const LABEL: Record<BuildName, string> = { react: 'React', rc: 'React Compiler', signals: 'React Signal Compiler' };
const COUNTS = [500, 1000, 2000, 4000, 8000];
/** The timed test's number of balls, as in the benchmark suite. */
const TIMED_COUNT = 1000;
/** The limit search: from here, ×1.25 a step, up to the cap. */
const RAMP_START = 250;
const RAMP_CAP = 20000;

type Driver = { step: (i: number) => void; setCount: (n: number) => void };
const driverOf = (b: Build) => b.module.driver as unknown as Driver;

interface Point {
  n: number;
  fps: number;
  js: number;
}
interface Ramp {
  status: string;
  refresh: number;
  points: Record<BuildName, Point[]>;
  best: Partial<Record<BuildName, number>>;
  done: boolean;
}

const nextFrame = () => new Promise<number>((r) => requestAnimationFrame(r));
const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));

/** The display's refresh rate, rounded to a common one: the frame rate the stage can reach. */
async function measureRefresh(): Promise<number> {
  await nextFrame();
  const t0 = await nextFrame();
  let frames = 0;
  let t = t0;
  while (t - t0 < 500) {
    t = await nextFrame();
    frames++;
  }
  const fps = (frames * 1000) / (t - t0);
  return [30, 60, 75, 90, 100, 120, 144, 165, 240].reduce((a, b) => (Math.abs(b - fps) < Math.abs(a - fps) ? b : a));
}

function useAllBuilds(name: string): Record<BuildName, Build> | null {
  const [builds, setBuilds] = useState<Record<BuildName, Build> | null>(null);
  useEffect(() => {
    let live = true;
    const load = loaders[name]!;
    Promise.all(BUILDS.map((b) => load[b]())).then((all) => {
      if (!live) return;
      setBuilds(Object.fromEntries(all.map(([module, track], i) => [BUILDS[i], { module, track }])) as Record<BuildName, Build>);
    });
    return () => {
      live = false;
    };
  }, [name]);
  return builds;
}

export function BallsLab({ measured, height = 380 }: { measured?: Measured; height?: number }) {
  const builds = useAllBuilds('balls');
  const [active, setActive] = useState<BuildName>('signals');
  const [count, setCount] = useState(1000);
  const [playing, setPlaying] = useState(false);
  const [live, setLive] = useState<{ fps: number; js: number; renders: number } | null>(null);
  const [ramp, setRamp] = useState<Ramp | null>(null);
  const [timing, setTiming] = useState(false);
  const [result, setResult] = useState<{ react: number; rc: number; signals: number; n: number } | null>(null);
  const busy = timing || (ramp !== null && !ramp.done);

  // Which build is mounted, and promises waiting for one to mount.
  const mounted = useRef<BuildName | null>(null);
  const waiters = useRef<{ b: BuildName; resolve: () => void }[]>([]);
  const tick = useRef(0);
  const countRef = useRef(count);
  countRef.current = count;

  // Called from the example root's effects: change its count once they are over.
  const onMounted = (b: BuildName) => {
    setTimeout(() => {
      applyCount(b, countRef.current);
      mounted.current = b;
      for (const w of waiters.current.filter((w) => w.b === b)) w.resolve();
      waiters.current = waiters.current.filter((w) => w.b !== b);
    });
  };
  const mount = (b: BuildName) =>
    new Promise<void>((resolve) => {
      if (mounted.current === b) return resolve();
      waiters.current.push({ b, resolve });
      mounted.current = null;
      setActive(b);
    });
  const applyCount = (b: BuildName, n: number) => {
    const build = builds?.[b];
    if (!build) return;
    flushSync(() => {
      driverOf(build).setCount(n);
      flushSignals();
    });
  };
  /** One animation step, finished synchronously; returns milliseconds of JavaScript. */
  const step = (build: Build) => {
    const t0 = performance.now();
    flushSync(() => {
      driverOf(build).step(++tick.current);
      flushSignals();
    });
    return performance.now() - t0;
  };

  // Animate the mounted build, reporting frame rate, JavaScript per frame and re-renders.
  useEffect(() => {
    if (!playing || !builds || busy) return;
    const build = builds[active];
    let raf = 0;
    let frames = 0;
    let js = 0;
    let t0 = performance.now();
    let r0 = build.track.snapshot().total;
    const loop = () => {
      if (mounted.current === active) {
        js += step(build);
        frames++;
      }
      raf = requestAnimationFrame(loop);
    };
    raf = requestAnimationFrame(loop);
    const id = setInterval(() => {
      const now = performance.now();
      const total = build.track.snapshot().total;
      if (frames) setLive({ fps: (frames * 1000) / (now - t0), js: js / frames, renders: (total - r0) / frames });
      frames = 0;
      js = 0;
      t0 = now;
      r0 = total;
    }, 500);
    return () => {
      cancelAnimationFrame(raf);
      clearInterval(id);
    };
  }, [playing, builds, active, busy]);

  /** Animate `build` for settle + measure milliseconds; frame rate and JavaScript over the measure part. */
  const animateFor = async (build: Build, settle: number, measure: number) => {
    let t = await nextFrame();
    const start = t;
    while (t - start < settle) {
      step(build);
      t = await nextFrame();
    }
    const m0 = t;
    let frames = 0;
    let js = 0;
    while (t - m0 < measure) {
      js += step(build);
      frames++;
      t = await nextFrame();
    }
    return { fps: (frames * 1000) / (t - m0), js: js / frames };
  };

  const findLimit = async () => {
    if (!builds) return;
    setPlaying(false);
    setResult(null);
    const state: Ramp = { status: 'Measuring the display’s refresh rate…', refresh: 60, points: { react: [], rc: [], signals: [] }, best: {}, done: false };
    const show = () => setRamp({ ...state, points: { ...state.points }, best: { ...state.best } });
    show();
    state.refresh = await measureRefresh();
    // Full frame rate: within 10% of the display's.
    const threshold = state.refresh * 0.9;
    const round50 = (n: number) => Math.round(n / 50) * 50;
    for (const b of BUILDS) {
      await mount(b);
      /** Animate n balls; true if the build kept full frame rate. */
      const tryCount = async (n: number) => {
        state.status = `${LABEL[b]}: ${fmtInt(n)} balls…`;
        show();
        applyCount(b, n);
        const m = await animateFor(builds[b], 250, 750);
        state.points[b] = [...state.points[b], { n, ...m }].sort((p, q) => p.n - q.n);
        return m.fps >= threshold;
      };
      // Grow by a quarter until a step misses, then narrow down between the
      // last count that kept up and the first that did not.
      let lo = 0;
      let hi = 0;
      for (let n = RAMP_START; n <= RAMP_CAP; n = round50(n * 1.25)) {
        if (await tryCount(n)) lo = n;
        else {
          hi = n;
          break;
        }
      }
      while (lo && hi && hi - lo > Math.max(100, lo * 0.04)) {
        const mid = round50((lo + hi) / 2);
        if (mid <= lo || mid >= hi) break;
        if (await tryCount(mid)) lo = mid;
        else hi = mid;
      }
      if (lo) state.best[b] = lo;
      show();
    }
    applyCount('signals', countRef.current);
    await mount('signals');
    applyCount('signals', countRef.current);
    state.status = '';
    state.done = true;
    show();
  };

  const runTimed = async () => {
    if (!builds) return;
    setPlaying(false);
    setTiming(true);
    setResult(null);
    const best: Record<BuildName, number> = { react: Infinity, rc: Infinity, signals: Infinity };
    let n = 60;
    try {
      for (const b of BUILDS) {
        await mount(b);
        applyCount(b, TIMED_COUNT);
        await wait(150);
        const next = () => ++tick.current;
        timedBatch('driver', builds[b], null, next, 20);
        // Size the rounds so each runs for at least 40 ms.
        const sample = timedBatch('driver', builds[b], null, next, 20);
        n = Math.max(n, Math.min(400, Math.ceil(40 / Math.max(sample, 0.01))));
        for (let round = 0; round < 6; round++) {
          best[b] = Math.min(best[b], timedBatch('driver', builds[b], null, next, n));
          await nextFrame();
        }
      }
    } finally {
      applyCount('signals', countRef.current);
      await mount('signals');
      applyCount('signals', countRef.current);
      setTiming(false);
    }
    setResult({ ...best, n });
  };

  const choose = (b: BuildName) => {
    setLive(null);
    mounted.current = null;
    setActive(b);
  };
  const changeCount = (n: number) => {
    setCount(n);
    setLive(null);
    if (mounted.current) applyCount(mounted.current, n);
  };

  return (
    <section className="runner balls-lab" aria-label="The balls test">
      <div className="stage-bar">
        <span className="segmented" role="radiogroup" aria-label="Build">
          {BUILDS.map((b) => (
            <button key={b} type="button" role="radio" aria-checked={active === b} className={active === b ? 'on' : undefined} disabled={busy} onClick={() => choose(b)}>
              {LABEL[b]}
            </button>
          ))}
        </span>
        <span className="segmented" role="radiogroup" aria-label="Balls">
          {COUNTS.map((n) => (
            <button key={n} type="button" role="radio" aria-checked={count === n} className={count === n ? 'on' : undefined} disabled={busy} onClick={() => changeCount(n)}>
              {fmtInt(n)}
            </button>
          ))}
        </span>
        <span className="spacer" />
        <button type="button" className="btn sm" aria-pressed={playing} disabled={!builds || busy} onClick={() => setPlaying(!playing)}>
          {playing ? 'Stop' : 'Animate'}
        </button>
        <button type="button" className="btn sm" disabled={!builds || busy} onClick={findLimit}>
          {ramp && !ramp.done ? 'Finding the limit…' : 'Find the limit'}
        </button>
        <button type="button" className="btn sm" disabled={!builds || busy} onClick={runTimed}>
          {timing ? 'Timing…' : 'Simulate and time'}
        </button>
      </div>
      <div className="balls-stage" style={{ height }}>
        {builds ? <MountApp key={active} build={builds[active]} onMounted={() => onMounted(active)} /> : <p className="loading">Loading…</p>}
        <span className="balls-badge">{LABEL[active]}</span>
      </div>
      <div className="frame-stats" aria-live="polite">
        {ramp && !ramp.done ? (
          <span className="now">{ramp.status}</span>
        ) : live && playing ? (
          <span className="now">
            <b>{LABEL[active]}</b> {Math.round(live.fps)} fps, {fmtMs(live.js)} of JavaScript per frame, {fmtInt(Math.round(live.renders))} component renders per frame
          </span>
        ) : (
          <span>Animate one build at a time: they share one main thread, so running two at once would slow both.</span>
        )}
      </div>
      {ramp && <RampChart ramp={ramp} />}
      {!result && !timing && measured && (
        <div className="result measured">
          <div className="result-figures">
            <div>
              <Figure base={measured.rc} ours={measured.signals} suffix=" JavaScript time per frame" />
              <small>than React Compiler alone ({fmtMs(measured.rc)} → {fmtMs(measured.signals)}, {fmtInt(TIMED_COUNT)} balls)</small>
            </div>
            <div>
              <Figure base={measured.react} ours={measured.signals} />
              <small>than plain React ({fmtMs(measured.react)} → {fmtMs(measured.signals)})</small>
            </div>
          </div>
          <span>Measured with this page’s timed test when the site was built ({measured.where}). Simulate and time to measure in your own browser.</span>
        </div>
      )}
      {result && (
        <div className="result" data-react={result.react} data-rc={result.rc} data-signals={result.signals} data-n={result.n}>
          <div className="result-figures">
            <div>
              <Figure base={result.rc} ours={result.signals} suffix=" JavaScript time per frame" />
              <small>than React Compiler alone ({fmtMs(result.rc)} → {fmtMs(result.signals)}, {fmtInt(TIMED_COUNT)} balls)</small>
            </div>
            <div>
              <Figure base={result.react} ours={result.signals} />
              <small>than plain React ({fmtMs(result.react)} → {fmtMs(result.signals)})</small>
            </div>
          </div>
          <span>
            Best of six rounds of {fmtInt(result.n)} frames per build in your browser, each build on its own, each frame finished
            synchronously: script and DOM writes, no layout or paint.
          </span>
        </div>
      )}
    </section>
  );
}

const COLORS: Record<BuildName, string> = { react: '#6e7380', rc: '#b4b8c0', signals: '#ff8f5e' };

/** Frame rate against the number of balls, one line per build, with the full-frame-rate line. */
function RampChart({ ramp }: { ramp: Ramp }) {
  const W = 720;
  const H = 240;
  const pad = { l: 44, r: 16, t: 14, b: 34 };
  const all = BUILDS.flatMap((b) => ramp.points[b]);
  const maxN = Math.max(4000, ...all.map((p) => p.n));
  const top = Math.max(ramp.refresh, ...all.map((p) => p.fps)) * 1.08;
  const x = (n: number) => pad.l + ((Math.log(n) - Math.log(RAMP_START)) / (Math.log(maxN) - Math.log(RAMP_START))) * (W - pad.l - pad.r);
  const y = (fps: number) => pad.t + (1 - fps / top) * (H - pad.t - pad.b);
  const ticks = [250, 500, 1000, 2000, 4000, 8000, 16000].filter((n) => n <= maxN);
  const threshold = ramp.refresh * 0.9;
  return (
    <div className="ramp">
      <svg viewBox={`0 0 ${W} ${H}`} role="img" aria-label="Frame rate against the number of balls, for each build">
        {[0, 0.5, 1].map((f) => (
          <g key={f}>
            <line x1={pad.l} x2={W - pad.r} y1={y(ramp.refresh * f)} y2={y(ramp.refresh * f)} className="grid" />
            <text x={pad.l - 8} y={y(ramp.refresh * f) + 4} textAnchor="end">{Math.round(ramp.refresh * f)}</text>
          </g>
        ))}
        <line x1={pad.l} x2={W - pad.r} y1={y(threshold)} y2={y(threshold)} className="threshold" />
        <text x={pad.l + 6} y={y(threshold) + 14} className="threshold-label">full frame rate</text>
        {ticks.map((n) => (
          <text key={n} x={x(n)} y={H - 12} textAnchor="middle">{n >= 1000 ? `${n / 1000}k` : n}</text>
        ))}
        <text x={pad.l} y={H - 0.5} className="axis-label">balls →</text>
        {BUILDS.map((b) => {
          const pts = ramp.points[b];
          if (!pts.length) return null;
          return (
            <g key={b}>
              <polyline points={pts.map((p) => `${x(p.n)},${y(p.fps)}`).join(' ')} fill="none" stroke={COLORS[b]} strokeWidth={b === 'signals' ? 2.5 : 2} strokeDasharray={b === 'react' ? '4 4' : undefined} />
              {pts.map((p) => <circle key={p.n} cx={x(p.n)} cy={y(p.fps)} r={2.5} fill={COLORS[b]} />)}
            </g>
          );
        })}
      </svg>
      <div className="ramp-legend">
        {BUILDS.map((b) => (
          <span key={b}>
            <i style={{ background: COLORS[b] }} />
            {LABEL[b]}
            <b>{ramp.best[b] ? `${fmtInt(ramp.best[b]!)} balls` : ramp.points[b].length ? 'below full rate' : '–'}</b>
          </span>
        ))}
        <small>Most balls at full frame rate ({ramp.refresh} Hz display, within 10%). Layout and paint count here, and they cost the same in every build.</small>
      </div>
    </div>
  );
}

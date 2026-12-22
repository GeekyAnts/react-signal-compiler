/**
 * Benchmark runner (SPEC §16). Serves bench/dist, drives each variant in
 * headless Chromium and reads script and task time from the DevTools
 * protocol around N updates. Variants are interleaved across rounds and the
 * median is reported.
 *
 *   node --experimental-strip-types bench/run.ts [--rounds 5] [--throttle 4] [--suite ticker] [--no-build]
 */
import { createServer, type Server } from 'node:http';
import { mkdirSync, readFileSync, writeFileSync, existsSync, statSync } from 'node:fs';
import { extname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium, type Browser } from 'playwright-core';
import { buildAll, VARIANTS } from './build.ts';

const args = process.argv.slice(2);
const arg = (name: string, fallback?: string) => {
  const i = args.indexOf(`--${name}`);
  return i === -1 ? fallback : args[i + 1];
};
const ROUNDS = Number(arg('rounds', '5'));
const THROTTLE = Number(arg('throttle', '1'));
const ONLY = arg('suite');
const ITERATIONS: Record<string, number> = {
  ticker: 60,
  'ticker-vanilla': 60,
  dashboard: 150,
  drag: 150,
  'list-update': 60,
  'list-select': 100,
  'list-swap': 60,
  'list-replace': 30,
  'list-plain-parent': 60,
  form: 60,
  balls: 60,
  'balls-state': 60,
};
const WARMUP = 10;

const here = fileURLToPath(new URL('.', import.meta.url));
const dist = join(here, 'dist');

function serve(): Promise<{ server: Server; url: string }> {
  const types: Record<string, string> = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css' };
  const server = createServer((req, res) => {
    const path = join(dist, decodeURIComponent(new URL(req.url!, 'http://x').pathname));
    const file = existsSync(path) && statSync(path).isDirectory() ? join(path, 'index.html') : path;
    if (!existsSync(file)) {
      res.writeHead(404).end();
      return;
    }
    res.writeHead(200, { 'content-type': types[extname(file)] ?? 'application/octet-stream' }).end(readFileSync(file));
  });
  return new Promise((resolve) => server.listen(0, () => resolve({ server, url: `http://localhost:${(server.address() as any).port}` })));
}

const JS_EVENTS = new Set(['FunctionCall', 'EvaluateScript', 'RunMicrotasks', 'FireAnimationFrame', 'TimerFire', 'EventDispatch', 'v8.run', 'V8.Execute', 'MinorGC', 'MajorGC']);
const RENDER_EVENTS = new Set(['UpdateLayoutTree', 'Layout', 'PrePaint', 'Paint', 'Layerize', 'Commit', 'UpdateLayer', 'HitTest']);

/** Sum top-level JS and rendering time on the page's renderer main thread. */
function analyzeTrace(buffer: Buffer): { jsMs: number; renderMs: number } {
  const events: any[] = JSON.parse(buffer.toString()).traceEvents;
  const mains = events.filter((e) => e.ph === 'M' && e.name === 'thread_name' && e.args?.name === 'CrRendererMain');
  // The busiest renderer main thread is the page's.
  let best = { key: '', count: -1 };
  for (const m of mains) {
    const key = `${m.pid}/${m.tid}`;
    const count = events.filter((e) => e.pid === m.pid && e.tid === m.tid).length;
    if (count > best.count) best = { key, count };
  }
  const own = events
    .filter((e) => e.ph === 'X' && `${e.pid}/${e.tid}` === best.key && typeof e.dur === 'number')
    .sort((a, b) => a.ts - b.ts || b.dur - a.dur);
  let jsMs = 0;
  let renderMs = 0;
  // Count an event only when no event of the same class encloses it.
  let jsEnd = -1;
  let renderEnd = -1;
  for (const e of own) {
    const end = e.ts + e.dur;
    if (JS_EVENTS.has(e.name)) {
      if (e.ts >= jsEnd) {
        jsMs += e.dur / 1000;
        jsEnd = end;
      }
    } else if (RENDER_EVENTS.has(e.name)) {
      if (e.ts >= renderEnd) {
        renderMs += e.dur / 1000;
        renderEnd = end;
      }
    }
  }
  return { jsMs, renderMs };
}

interface Sample {
  jsMs: number;
  renderMs: number;
  scriptMs: number;
  taskMs: number;
  layoutMs: number;
  renders: number;
  wallMs: number;
}

async function measure(browser: Browser, base: string, variant: string, suite: string, n: number) {
  const context = await browser.newContext({ viewport: { width: 1280, height: 900 } });
  const page = await context.newPage();
  const cdp = await context.newCDPSession(page);
  await cdp.send('Performance.enable');
  if (THROTTLE > 1) await cdp.send('Emulation.setCPUThrottlingRate', { rate: THROTTLE });
  await page.goto(`${base}/${variant}/index.html`);
  await page.waitForFunction(() => (window as any).__bench);
  await page.evaluate((s) => (window as any).__bench.mount(s), suite);
  await page.evaluate((w) => (window as any).__bench.run(w, 0), WARMUP);
  const metrics = async () =>
    Object.fromEntries(((await cdp.send('Performance.getMetrics')) as any).metrics.map((m: any) => [m.name, m.value]));
  const categories = ['devtools.timeline', 'disabled-by-default-devtools.timeline', 'v8.execute'];
  // Harness cost: the same loop with no updates (frame waits, evaluate).
  const idle0 = await metrics();
  await browser.startTracing(page, { categories });
  await page.evaluate((count) => (window as any).__bench.run(count, 0, true), n);
  const idleTrace = analyzeTrace(await browser.stopTracing());
  const idle1 = await metrics();
  const before = await metrics();
  await browser.startTracing(page, { categories });
  const result = await page.evaluate(([count, offset]) => (window as any).__bench.run(count, offset), [n, WARMUP]);
  const runTrace = analyzeTrace(await browser.stopTracing());
  const after = await metrics();
  const html: string = await page.evaluate(() => (window as any).__bench.html());
  await context.close();
  const d = (k: string) => ((after[k] - before[k]) * 1000) / n;
  const idle = (k: string) => ((idle1[k] - idle0[k]) * 1000) / n;
  const sample: Sample = {
    jsMs: (runTrace.jsMs - idleTrace.jsMs) / n,
    renderMs: (runTrace.renderMs - idleTrace.renderMs) / n,
    scriptMs: d('ScriptDuration'),
    // Main-thread time per update: every task (script, microtasks, style,
    // layout) minus what the harness loop costs with no updates.
    taskMs: d('TaskDuration') - idle('TaskDuration'),
    layoutMs: d('LayoutDuration') + d('RecalcStyleDuration'),
    renders: result.renders / n,
    wallMs: result.wallMs / n,
  };
  return { sample, html };
}

const median = (xs: number[]) => {
  const s = [...xs].sort((a, b) => a - b);
  const m = Math.floor(s.length / 2);
  return s.length % 2 ? s[m]! : (s[m - 1]! + s[m]!) / 2;
};

async function main() {
  if (!args.includes('--no-build')) await buildAll();
  const { server, url } = await serve();
  const browser = await chromium.launch();
  const variants = Object.keys(VARIANTS);
  const page = await browser.newPage();
  await page.goto(`${url}/${variants[0]}/index.html`);
  const suites: { name: string; title: string; description: string; bound: boolean }[] = await page.evaluate(
    () => (window as any).__bench.suites,
  );
  await page.close();

  const results: any = { date: new Date().toISOString(), browser: browser.version(), throttle: THROTTLE, rounds: ROUNDS, suites: [] };
  for (const suite of suites) {
    if (ONLY && !ONLY.split(',').includes(suite.name)) continue;
    const n = ITERATIONS[suite.name] ?? 100;
    const samples: Record<string, Sample[]> = Object.fromEntries(variants.map((v) => [v, []]));
    const htmls: Record<string, string> = {};
    for (let round = 0; round < ROUNDS; round++) {
      // Rotate the order each round so no variant always runs first.
      const order = variants.map((_, i) => variants[(i + round) % variants.length]!);
      for (const v of order) {
        // A page occasionally fails to load in headless Chromium: retry once.
        const { sample, html } = await measure(browser, url, v, suite.name, n).catch(() => measure(browser, url, v, suite.name, n));
        samples[v]!.push(sample);
        htmls[v] = html;
      }
    }
    const sameDom = variants.every((v) => htmls[v] === htmls[variants[0]!]);
    const summary: any = { ...suite, iterations: n, sameDom, variants: {} };
    for (const v of variants) {
      const s = samples[v]!;
      summary.variants[v] = {
        jsMs: median(s.map((x) => x.jsMs)),
        renderMs: median(s.map((x) => x.renderMs)),
        jsSamples: s.map((x) => x.jsMs),
        scriptMs: median(s.map((x) => x.scriptMs)),
        taskMs: median(s.map((x) => x.taskMs)),
        layoutMs: median(s.map((x) => x.layoutMs)),
        renders: median(s.map((x) => x.renders)),
        taskSamples: s.map((x) => x.taskMs),
      };
    }
    const rc = summary.variants['react-compiler'];
    const sig = summary.variants['signals+react-compiler'];
    summary.jsSpeedup = rc.jsMs / sig.jsMs;
    summary.taskSpeedup = rc.taskMs / sig.taskMs;
    results.suites.push(summary);
    const fmt = (x: number) => x.toFixed(2).padStart(6);
    const r = summary.variants.react;
    console.log(
      `${suite.name.padEnd(9)} JS ms/update: react ${fmt(r.jsMs)} rc ${fmt(rc.jsMs)} signals+rc ${fmt(sig.jsMs)} (${summary.jsSpeedup.toFixed(2)}x) | ` +
        `main thread: rc ${fmt(rc.taskMs)} signals+rc ${fmt(sig.taskMs)} (${summary.taskSpeedup.toFixed(2)}x) | render ${fmt(rc.renderMs)}/${fmt(sig.renderMs)} | ` +
        `components/update ${rc.renders.toFixed(0)} vs ${sig.renders.toFixed(0)} | dom ${sameDom ? 'same' : 'DIFFERENT'}`,
    );
  }
  await browser.close();
  server.close();
  mkdirSync(join(here, 'results'), { recursive: true });
  const name = `${THROTTLE > 1 ? `throttle${THROTTLE}-` : ''}latest.json`;
  const file = join(here, 'results', name);
  // --suite runs one suite: keep the other suites' results, replace this one's.
  if (ONLY && existsSync(file)) {
    const previous = JSON.parse(readFileSync(file, 'utf8'));
    for (const s of results.suites) {
      s.date = results.date;
      s.rounds = ROUNDS;
      const i = previous.suites.findIndex((p: any) => p.name === s.name);
      if (i === -1) previous.suites.push(s);
      else previous.suites[i] = s;
    }
    writeFileSync(file, JSON.stringify(previous, null, 2));
  } else writeFileSync(file, JSON.stringify(results, null, 2));
  console.log(`wrote bench/results/${name}`);
}

await main();

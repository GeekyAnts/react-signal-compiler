/**
 * CPU profile one suite in one variant and print the functions with the most
 * self time. node --experimental-strip-types bench/profile.ts list-replace [variant] [n]
 */
import { createServer } from 'node:http';
import { readFileSync, existsSync, statSync } from 'node:fs';
import { extname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright-core';

const [suite = 'list-replace', variant = 'signals+react-compiler', count = '30'] = process.argv.slice(2);
const dist = join(fileURLToPath(new URL('.', import.meta.url)), 'dist');
const server = createServer((req, res) => {
  const path = join(dist, decodeURIComponent(new URL(req.url!, 'http://x').pathname));
  const file = existsSync(path) && statSync(path).isDirectory() ? join(path, 'index.html') : path;
  if (!existsSync(file)) return void res.writeHead(404).end();
  res.writeHead(200, { 'content-type': extname(file) === '.html' ? 'text/html' : 'text/javascript' }).end(readFileSync(file));
});
await new Promise<void>((r) => server.listen(0, () => r()));
const url = `http://localhost:${(server.address() as any).port}`;
const browser = await chromium.launch();
const page = await browser.newPage();
const cdp = await page.context().newCDPSession(page);
await page.goto(`${url}/${variant}/index.html`);
await page.waitForFunction(() => (window as any).__bench);
await page.evaluate((s) => (window as any).__bench.mount(s), suite);
await page.evaluate(() => (window as any).__bench.run(5, 0));
await cdp.send('Profiler.enable');
await cdp.send('Profiler.setSamplingInterval', { interval: 50 });
await cdp.send('Profiler.start');
await page.evaluate((n) => (window as any).__bench.run(n, 5), Number(count));
const { profile } = (await cdp.send('Profiler.stop')) as any;
const self = new Map<string, number>();
const dt = profile.timeDeltas as number[];
const byId = new Map(profile.nodes.map((n: any) => [n.id, n]));
profile.samples.forEach((id: number, i: number) => {
  const n: any = byId.get(id);
  const f = n.callFrame;
  const key = `${f.functionName || '(anon)'} ${f.url.split('/').pop()}:${f.lineNumber + 1}`;
  self.set(key, (self.get(key) ?? 0) + (dt[i] ?? 0));
});
const total = [...self.values()].reduce((a, b) => a + b, 0);
const rows = [...self.entries()].filter(([k]) => !/\(idle\)|\(program\)|\(garbage/.test(k)).sort((a, b) => b[1] - a[1]).slice(0, 28);
console.log(`${suite} / ${variant}: ${(total / 1000).toFixed(0)} ms sampled`);
for (const [k, v] of rows) console.log(`${(v / 1000).toFixed(1).padStart(7)} ms  ${k}`);
await browser.close();
server.close();

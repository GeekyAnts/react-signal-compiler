// Run every playground example's timed test in headless Chromium and save the
// results to website/data/timings.json, which the playground's cards and
// example pages show. Each example is loaded several times and the median of
// each build's result is kept.
//
// Needs the exported site, built under the GitHub Pages base path:
//   BASE_PATH=/react-signal-compiler pnpm --dir website build
//   node website/scripts/timings.mjs [--loads 3]
// Then build again so the pages pick the new numbers up. Run it again
// whenever an example or the compiler changes.
import { chromium } from 'playwright-core';
import { createServer } from 'node:http';
import { cpus } from 'node:os';
import { readFileSync, writeFileSync, existsSync, statSync } from 'node:fs';
import { join, extname } from 'node:path';

const site = new URL('..', import.meta.url).pathname;
const out = join(site, 'out');
const prefix = '/react-signal-compiler';
const args = process.argv.slice(2);
const LOADS = Number(args[args.indexOf('--loads') + 1] || 3);

const types = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml', '.woff2': 'font/woff2', '.txt': 'text/plain' };
const server = createServer((req, res) => {
  const path = decodeURIComponent(new URL(req.url, 'http://x').pathname);
  if (!path.startsWith(prefix)) return res.writeHead(404).end();
  let p = join(out, path.slice(prefix.length));
  if (existsSync(p) && statSync(p).isDirectory()) p = join(p, 'index.html');
  if (!existsSync(p)) return res.writeHead(404).end();
  res.writeHead(200, { 'content-type': types[extname(p)] || 'application/octet-stream' }).end(readFileSync(p));
});
await new Promise((r) => server.listen(0, r));
const base = `http://localhost:${server.address().port}${prefix}/`;

const slugs = [...readFileSync(join(site, 'lib/examples.ts'), 'utf8').matchAll(/slug: '([^']+)'/g)].map((m) => m[1]);
const median = (xs) => {
  const s = [...xs].sort((a, b) => a - b);
  return s.length % 2 ? s[(s.length - 1) / 2] : (s[s.length / 2 - 1] + s[s.length / 2]) / 2;
};
const us = (ms) => `${(ms * 1000).toFixed(1).padStart(7)} µs`;

const browser = await chromium.launch();
const examples = {};
for (const slug of slugs) {
  const runs = [];
  for (let k = 0; k < LOADS; k++) {
    const page = await browser.newPage({ viewport: { width: 1280, height: 900 } });
    page.on('pageerror', (e) => console.error(`${slug}: ${e.message}`));
    await page.goto(`${base}playground/${slug}/`);
    const button = page.getByRole('button', { name: 'Simulate and time' });
    await page.waitForFunction(() => [...document.querySelectorAll('button')].some((b) => b.textContent === 'Simulate and time' && !b.disabled), null, { timeout: 60000 });
    await page.waitForTimeout(500);
    await button.click();
    const result = await page.waitForSelector('.result[data-rc]', { timeout: 180000 });
    runs.push(await result.evaluate((e) => ({ react: Number(e.dataset.react), rc: Number(e.dataset.rc), signals: Number(e.dataset.signals) })));
    await page.close();
  }
  const t = { react: median(runs.map((r) => r.react)), rc: median(runs.map((r) => r.rc)), signals: median(runs.map((r) => r.signals)) };
  examples[slug] = t;
  console.log(`${slug.padEnd(16)} react ${us(t.react)}  rc ${us(t.rc)}  signals ${us(t.signals)}  vs rc ${(t.rc / t.signals).toFixed(2)}x  vs react ${(t.react / t.signals).toFixed(2)}x`);
}
await browser.close();
server.close();

const machine = cpus()[0]?.model.trim() ?? 'unknown machine';
const browserName = `headless Chromium ${browser.version().split('.')[0]}`;
const file = join(site, 'data/timings.json');
writeFileSync(file, `${JSON.stringify({ date: new Date().toISOString(), browser: browserName, machine, loads: LOADS, examples }, null, 2)}\n`);
console.log(`wrote ${file}`);

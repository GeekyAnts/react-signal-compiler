// Export the landing page's benchmark card as an image for sharing, at twice
// its size on screen: website/public/benchmark.png (and website/out, so the
// current build has it too). Run after a build, and again when the
// benchmark results change:
//   BASE_PATH=/react-signal-compiler pnpm --dir website build
//   node website/scripts/bench-image.mjs
import { chromium } from 'playwright-core';
import { createServer } from 'node:http';
import { copyFileSync, readFileSync, existsSync, statSync } from 'node:fs';
import { join, extname } from 'node:path';

const site = new URL('..', import.meta.url).pathname;
const out = join(site, 'out');
const prefix = '/react-signal-compiler';
const types = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml', '.woff2': 'font/woff2' };
const server = createServer((req, res) => {
  const path = decodeURIComponent(new URL(req.url, 'http://x').pathname);
  if (!path.startsWith(prefix)) return res.writeHead(404).end();
  let p = join(out, path.slice(prefix.length));
  if (existsSync(p) && statSync(p).isDirectory()) p = join(p, 'index.html');
  if (!existsSync(p)) return res.writeHead(404).end();
  res.writeHead(200, { 'content-type': types[extname(p)] || 'application/octet-stream' }).end(readFileSync(p));
});
await new Promise((r) => server.listen(0, r));

const browser = await chromium.launch();
// 1240 wide: the card comes out about 1200 × 1200 CSS pixels, square for social posts.
const page = await browser.newPage({ viewport: { width: 1240, height: 1400 }, deviceScaleFactor: 2 });
await page.goto(`http://localhost:${server.address().port}${prefix}/`);
await page.evaluate(() => document.fonts.ready);
// The sticky nav would sit over the card once it scrolls into view.
await page.addStyleTag({ content: '.nav { display: none !important; } #benchmark-card { border-radius: 0; border: 0; }' });
const card = await page.$('#benchmark-card');
const target = join(site, 'public/benchmark.png');
await card.screenshot({ path: target });
copyFileSync(target, join(out, 'benchmark.png'));
const box = await card.boundingBox();
console.log(`wrote ${target} (${Math.round(box.width * 2)} × ${Math.round(box.height * 2)})`);
await browser.close();
server.close();

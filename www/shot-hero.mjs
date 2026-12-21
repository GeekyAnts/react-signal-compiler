// Screenshot the first screen of the built landing page: node www/shot-hero.mjs
import { chromium } from 'playwright-core';
import { createServer } from 'node:http';
import { readFileSync, existsSync, statSync } from 'node:fs';
import { join, extname } from 'node:path';
const dist = new URL('./dist', import.meta.url).pathname;
const types = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css' };
const server = createServer((req, res) => { let p = join(dist, new URL(req.url, 'http://x').pathname); if (existsSync(p) && statSync(p).isDirectory()) p = join(p, 'index.html'); if (!existsSync(p)) return res.writeHead(404).end(); res.writeHead(200, { 'content-type': types[extname(p)] || 'application/octet-stream' }).end(readFileSync(p)); });
await new Promise((r) => server.listen(0, r));
const browser = await chromium.launch();
for (const scheme of ['light', 'dark']) {
  const page = await browser.newPage({ viewport: { width: 1280, height: 800 }, colorScheme: scheme });
  await page.goto(`http://localhost:${server.address().port}/`);
  await page.waitForTimeout(700);
  await page.screenshot({ path: new URL(`./shot-hero-${scheme}.png`, import.meta.url).pathname });
  await page.close();
}
await browser.close();
server.close();

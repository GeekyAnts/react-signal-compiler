// Serve the assembled _site under /react-signal-compiler/ (as GitHub Pages
// does) and check both pages and the links between them.
import { chromium } from 'playwright-core';
import { createServer } from 'node:http';
import { readFileSync, existsSync, statSync } from 'node:fs';
import { join, extname } from 'node:path';
const root = new URL('../_site', import.meta.url).pathname;
const prefix = '/react-signal-compiler';
const types = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css' };
const server = createServer((req, res) => {
  const path = new URL(req.url, 'http://x').pathname;
  if (!path.startsWith(prefix)) return res.writeHead(404).end();
  let p = join(root, decodeURIComponent(path.slice(prefix.length)));
  if (existsSync(p) && statSync(p).isDirectory()) p = join(p, 'index.html');
  if (!existsSync(p)) return res.writeHead(404).end();
  res.writeHead(200, { 'content-type': types[extname(p)] || 'application/octet-stream' }).end(readFileSync(p));
});
await new Promise((r) => server.listen(0, r));
const base = `http://localhost:${server.address().port}${prefix}/`;
const browser = await chromium.launch();
const page = await browser.newPage();
const errors = [];
page.on('pageerror', (e) => errors.push(e.message));
page.on('console', (m) => m.type() === 'error' && errors.push(m.text().slice(0, 200)));
await page.goto(base);
console.log('home:', await page.title());
await page.click('nav a:has-text("Playground")');
await page.waitForLoadState('networkidle');
await page.waitForTimeout(800);
console.log('playground:', page.url().replace(base, '/'), '| sections', await page.$$eval('section', (s) => s.length));
await page.click('nav.top a:has-text("Home")');
await page.waitForLoadState('networkidle');
console.log('back home:', page.url().replace(base, '/'), '|', await page.title());
console.log('errors:', errors.length ? errors.join('\n') : 'none');
await browser.close();
server.close();

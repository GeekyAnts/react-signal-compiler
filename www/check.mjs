// Drive the built landing page: errors, demo render counts, screenshots.
//   node www/check.mjs [--shots]
import { chromium } from 'playwright-core';
import { createServer } from 'node:http';
import { readFileSync, existsSync, statSync } from 'node:fs';
import { join, extname } from 'node:path';
const dist = new URL('./dist', import.meta.url).pathname;
const types = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml' };
const server = createServer((req, res) => {
  let p = join(dist, decodeURIComponent(new URL(req.url, 'http://x').pathname));
  if (existsSync(p) && statSync(p).isDirectory()) p = join(p, 'index.html');
  if (!existsSync(p)) return res.writeHead(404).end();
  res.writeHead(200, { 'content-type': types[extname(p)] || 'application/octet-stream' }).end(readFileSync(p));
});
await new Promise((r) => server.listen(0, r));
const url = `http://localhost:${server.address().port}/`;
const browser = await chromium.launch();
const shots = process.argv.includes('--shots');
for (const [width, scheme] of [[1280, 'light'], [390, 'dark']]) {
  const page = await browser.newPage({ viewport: { width, height: 900 }, colorScheme: scheme });
  const errors = [];
  page.on('console', (m) => { if (m.type() === 'error' || m.type() === 'warning') errors.push(m.text().slice(0, 300)); });
  page.on('pageerror', (e) => errors.push('pageerror: ' + e.message));
  await page.goto(url);
  await page.waitForTimeout(600);
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth);
  if (width === 1280) {
    for (const label of ['Drag both sliders for me', 'Score and select for me']) {
      const button = page.locator(`button.play:has-text("${label}")`);
      await button.scrollIntoViewIfNeeded();
      await button.click();
      await page.waitForTimeout(label.startsWith('Drag') ? 5200 : 10200);
      const box = button.locator('xpath=..');
      const counts = await box.locator('.count b').allTextContents();
      const same = await box.locator('.pane-body').evaluateAll((els) => els[0].innerHTML === els[1].innerHTML);
      console.log(`${label}: re-renders ${counts.join(' vs ')} | panes ${same ? 'identical' : 'differ'}`);
    }
  }
  if (shots) await page.screenshot({ path: new URL(`./shot-${width}.png`, import.meta.url).pathname, fullPage: true });
  console.log(`${width} ${scheme}: overflow ${overflow}, errors ${errors.length ? '\n  ' + errors.join('\n  ') : 'none'}`);
  await page.close();
}
await browser.close();
server.close();

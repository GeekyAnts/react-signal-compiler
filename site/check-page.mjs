import { chromium } from 'playwright-core';
import { createServer } from 'node:http';
import { readFileSync, existsSync, statSync } from 'node:fs';
import { join, extname } from 'node:path';
const dist = new URL('./dist', import.meta.url).pathname;
const types = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css' };
const server = createServer((req, res) => { let p = join(dist, new URL(req.url, 'http://x').pathname); if (existsSync(p) && statSync(p).isDirectory()) p = join(p, 'index.html'); if (!existsSync(p)) return res.writeHead(404).end(); res.writeHead(200, { 'content-type': types[extname(p)] || 'application/octet-stream' }).end(readFileSync(p)); });
await new Promise((r) => server.listen(0, r));
const url = `http://localhost:${server.address().port}/`;
const browser = await chromium.launch();
const errors = [];
for (const [w, theme] of [[1280, 'light'], [400, 'dark']]) {
  const page = await browser.newPage({ viewport: { width: w, height: 900 }, colorScheme: theme });
  page.on('console', (m) => { if (m.type() === 'error' || m.type() === 'warning') errors.push(`${w}: ${m.type()}: ${m.text().slice(0, 300)}`); });
  page.on('pageerror', (e) => errors.push(`${w}: pageerror: ${e.message}`));
  await page.goto(url);
  await page.waitForTimeout(1500);
  const hero = await page.$$eval('.hero .pane .stat b', (els) => els.map((e) => e.textContent));
  console.log(w, 'hero stats after 1.5s:', hero.join(' | '));
  const sideScroll = await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth);
  console.log(w, 'horizontal overflow:', sideScroll);
  if (w === 1280) {
    await page.screenshot({ path: new URL('./shot-top.png', import.meta.url).pathname });
    for (const tab of ['Keyed list', 'Form', 'Dashboard', 'Drag', 'Derived values', 'Todos', 'Counter']) {
      await page.click(`.playground .tabs button:has-text("${tab}")`);
      await page.waitForTimeout(200);
      await page.click('.playground button:has-text("Run timed test")');
      await page.waitForSelector('.playground .perf', { timeout: 20000 });
      const res = await page.$eval('.playground .perf h3', (e) => e.textContent);
      const panes = await page.$$eval('.playground .pane .body', (els) => els.map((e) => e.innerHTML.length));
      const same = await page.$$eval('.playground .pane .body', (els) => els[0].innerHTML === els[1].innerHTML);
      console.log('tab', tab.padEnd(15), '|', res, '| pane html', panes.join('/'), same ? 'identical' : 'differs');
    }
    await page.click('.playground .tabs button:has-text("Dashboard")');
    await page.click('.playground button:has-text("Stream updates")');
    await page.waitForTimeout(1000);
    await page.click('.playground button:has-text("Stop")');
    const st = await page.$$eval('.playground .pane .stat b', (els) => els.map((e) => e.textContent));
    console.log('dashboard stream stats:', st.join(' | '));
    await page.$eval('#playground', (e) => e.scrollIntoView());
    await page.screenshot({ path: new URL('./shot-play.png', import.meta.url).pathname });
  }
  await page.close();
}
console.log('errors:', errors.length ? '\n' + [...new Set(errors)].join('\n') : 'none');
await browser.close();
server.close();

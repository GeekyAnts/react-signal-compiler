// Drive the exported site (website/out) in Chromium, served under the same
// base path as GitHub Pages. node website/scripts/check.mjs [--shots]
import { chromium } from 'playwright-core';
import { createServer } from 'node:http';
import { readFileSync, existsSync, statSync } from 'node:fs';
import { join, extname } from 'node:path';

const out = new URL('../out', import.meta.url).pathname;
const prefix = '/react-signal-compiler';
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
const shots = process.argv.includes('--shots');
const browser = await chromium.launch();
const errors = [];
const watch = (page) => {
  page.on('pageerror', (e) => errors.push(`${page.url()}: ${e.message}`));
  page.on('console', (m) => (m.type() === 'error' || m.type() === 'warning') && !m.text().includes('willReadFrequently') && errors.push(`${page.url()}: ${m.text().slice(0, 240)}`));
};

// Landing page
const page = await browser.newPage({ viewport: { width: 1280, height: 900 } });
watch(page);
await page.goto(base);
console.log('home:', await page.title());
console.log('static text in HTML:', readFileSync(join(out, 'index.html'), 'utf8').includes('Fine-grained updates for the React you already write'));
for (const demo of await page.locator('[data-demo]').evaluateAll((els) => els.map((el) => el.dataset.demo))) {
  const label = demo;
  const box = page.locator(`[data-demo="${demo}"]`);
  const button = box.locator('.btn[aria-pressed]');
  await button.scrollIntoViewIfNeeded();
  await page.waitForTimeout(400);
  await button.click();
  await page.waitForTimeout(700);
  // While it plays, the overlay should be drawing outlines.
  const drawn = await page.evaluate(() => {
    const c = document.querySelector('canvas.highlights');
    const d = c.getContext('2d').getImageData(0, 0, c.width, c.height).data;
    let n = 0;
    for (let i = 3; i < d.length; i += 16) if (d[i] > 0) n++;
    return n;
  });
  if (shots && demo === 'thermostat') await box.screenshot({ path: new URL('../shot-highlight.png', import.meta.url).pathname });
  // The simulation stops by itself.
  await page.waitForFunction((d) => document.querySelector(`[data-demo="${d}"] .btn[aria-pressed]`).getAttribute('aria-pressed') === 'false', demo, { timeout: 30000 });
  await page.waitForTimeout(300);
  const counts = await box.locator('.pane-head button.metric b').allTextContents();
  const same = await box.locator('.pane-body').evaluateAll((els) => els[0].innerHTML === els[1].innerHTML);
  console.log(`  ${label}: ${counts.join(' vs ')} re-renders, panes ${same ? 'identical' : 'DIFFER'}, highlight pixels ${drawn}`);
}
if (shots) await page.screenshot({ path: new URL('../shot-home.png', import.meta.url).pathname, fullPage: true });

// Playground: index, then every example through the sidebar
await page.click('nav a:has-text("Playground")');
await page.waitForURL(/\/playground\/$/);
console.log('playground index cards:', await page.locator('.card').count());
const links = await page.locator('.sidebar a').evaluateAll((as) => as.map((a) => [a.getAttribute('href'), a.lastChild.textContent]));
for (const [href, title] of links) {
  if (!/\/playground\/[a-z-]+\/$/.test(href) || href.endsWith('/editor/')) continue;
  await page.click(`.sidebar a[href="${href}"]`);
  await page.waitForURL(`**${href}`);
  if (href.endsWith('/balls/')) {
    // One build at a time: the timed test, then the limit search and its chart.
    await page.waitForSelector('.balls-stage .ball', { timeout: 15000 });
    await page.click('button:has-text("Simulate and time")');
    await page.waitForSelector('.result[data-rc]', { timeout: 180000 });
    const [vsRc, vsReact] = (await page.locator('.result[data-rc] b').allTextContents()).map((t) => t.replace(' JavaScript time per frame', ''));
    const balls = await page.locator('.balls-stage .ball').count();
    await page.click('button:has-text("Find the limit")');
    await page.waitForSelector('button:has-text("Find the limit"):not([disabled])', { timeout: 300000 });
    const legend = (await page.locator('.ramp-legend span').allTextContents()).join(' | ');
    const lines = await page.locator('.ramp polyline').count();
    console.log(`  ${title.padEnd(16)} vs RC ${vsRc.padEnd(12)} vs React ${vsReact.padEnd(12)} balls after test ${balls}, limit: ${legend}${lines === 3 ? '' : ` (${lines} chart lines!)`}`);
    continue;
  }
  await page.waitForSelector('.runner-panes .pane-body > div > *', { timeout: 10000 });
  await page.waitForTimeout(300);
  await page.click('button:has-text("Simulate and time")');
  await page.waitForSelector('.result[data-rc]', { timeout: 120000 });
  const [vsRc, vsReact] = (await page.locator('.result[data-rc] b').allTextContents()).map((t) => t.replace(' JavaScript time per update', ''));
  const counts = await page.locator('.runner-panes .pane-head button.metric b').allTextContents();
  const same = await page.locator('.runner-panes .pane-body').evaluateAll((els) => els[0].innerHTML === els[1].innerHTML);
  const active = await page.locator('.sidebar a.active').evaluate((a) => a.lastChild.textContent);
  // The hidden plain React copy must be gone once the test is over.
  const leftover = await page.locator('body > div[aria-hidden="true"]').count();
  console.log(`  ${title.padEnd(16)} vs RC ${vsRc.padEnd(12)} vs React ${vsReact.padEnd(12)} re-renders ${counts.join(' vs ').padEnd(14)} panes ${same ? 'identical' : 'DIFFER'}${active === title ? '' : ' (sidebar not active!)'}${leftover ? ' (hidden copy left behind!)' : ''}`);
}
if (shots) await page.screenshot({ path: new URL('../shot-example.png', import.meta.url).pathname, fullPage: true });

// Editor
await page.click('.sidebar a:has-text("Compile your own")');
await page.waitForURL('**/playground/editor/');
await page.click('button:has-text("Compile and run")');
await page.waitForSelector('.runner-panes .pane', { timeout: 30000 });
await page.locator('.runner-panes .pane').nth(1).locator('.pane-body button').first().click();
await page.locator('.runner-panes .pane').nth(0).locator('.pane-body button').first().click();
await page.waitForTimeout(500);
console.log('editor:', (await page.locator('.runner-panes .pane-head').allTextContents()).join(' | '), '| report rows', await page.locator('table.report tbody tr').count());
if (shots) await page.screenshot({ path: new URL('../shot-editor.png', import.meta.url).pathname, fullPage: true });

// Phone, dark
const phone = await browser.newPage({ viewport: { width: 390, height: 844 }, colorScheme: 'dark' });
watch(phone);
for (const path of ['', 'playground/keyed-list/']) {
  await phone.goto(base + path);
  await phone.waitForTimeout(800);
  console.log(`phone ${path || 'home'}: overflow ${await phone.evaluate(() => document.documentElement.scrollWidth > innerWidth)}`);
  if (shots) await phone.screenshot({ path: new URL(`../shot-phone-${path ? 'example' : 'home'}.png`, import.meta.url).pathname, fullPage: false });
}
console.log('errors:', errors.length ? '\n  ' + errors.join('\n  ') : 'none');
await browser.close();
server.close();

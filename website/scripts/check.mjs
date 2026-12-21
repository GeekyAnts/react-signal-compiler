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
  page.on('console', (m) => (m.type() === 'error' || m.type() === 'warning') && errors.push(`${page.url()}: ${m.text().slice(0, 240)}`));
};

// Landing page
const page = await browser.newPage({ viewport: { width: 1280, height: 900 } });
watch(page);
await page.goto(base);
console.log('home:', await page.title());
console.log('static text in HTML:', readFileSync(join(out, 'index.html'), 'utf8').includes('Write the React you already write'));
for (const label of ['Drag both sliders for me', 'Score and select for me']) {
  const button = page.locator(`button.play:has-text("${label}")`);
  await button.scrollIntoViewIfNeeded();
  await page.waitForTimeout(400);
  await button.click();
  await page.waitForTimeout(label.startsWith('Drag') ? 5400 : 10400);
  const box = button.locator('xpath=..');
  const counts = await box.locator('.count b').allTextContents();
  const same = await box.locator('.pane-body').evaluateAll((els) => els[0].innerHTML === els[1].innerHTML);
  console.log(`  ${label}: ${counts.join(' vs ')} re-renders, panes ${same ? 'identical' : 'DIFFER'}`);
}
if (shots) await page.screenshot({ path: new URL('../shot-home.png', import.meta.url).pathname, fullPage: true });

// Playground: index, then every example through the sidebar
await page.click('nav a:has-text("Playground")');
await page.waitForURL(/\/playground\/$/);
console.log('playground index cards:', await page.locator('.card').count());
const links = await page.locator('.sidebar a').evaluateAll((as) => as.map((a) => [a.getAttribute('href'), a.querySelector('b').textContent]));
for (const [href, title] of links) {
  if (!/\/playground\/[a-z-]+\/$/.test(href) || href.endsWith('/editor/')) continue;
  await page.click(`.sidebar a[href="${href}"]`);
  await page.waitForURL(`**${href}`);
  await page.waitForSelector('.runner-panes .pane-body > div > *', { timeout: 10000 });
  await page.waitForTimeout(300);
  await page.click('button:has-text("Run a timed test")');
  await page.waitForSelector('.result', { timeout: 30000 });
  const result = (await page.locator('.result b').textContent()).replace(' per update, in your browser', '');
  const counts = await page.locator('.pane-stats button.stat b').allTextContents();
  const same = await page.locator('.runner-panes .pane-body').evaluateAll((els) => els[0].innerHTML === els[1].innerHTML);
  const active = await page.locator('.sidebar a.active b').textContent();
  console.log(`  ${title.padEnd(16)} ${result.padEnd(28)} re-renders ${counts.join(' vs ').padEnd(14)} panes ${same ? 'identical' : 'DIFFER'}${active === title ? '' : ' (sidebar not active!)'}`);
}
if (shots) await page.screenshot({ path: new URL('../shot-example.png', import.meta.url).pathname, fullPage: true });

// Editor
await page.click('.sidebar a:has-text("Compile your own")');
await page.waitForURL('**/playground/editor/');
await page.click('button:has-text("Compile and run")');
await page.waitForSelector('.runner-panes .pane', { timeout: 30000 });
await page.locator('.runner-panes .pane').nth(1).locator('button').first().click();
await page.locator('.runner-panes .pane').nth(0).locator('button').first().click();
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

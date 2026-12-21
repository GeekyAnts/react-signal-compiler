// Screenshot chosen sections of the built page: node site/shot-sections.mjs results limits
import { chromium } from 'playwright-core';
import { createServer } from 'node:http';
import { readFileSync, existsSync, statSync } from 'node:fs';
import { join, extname } from 'node:path';
const dist = new URL('./dist', import.meta.url).pathname;
const types = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css' };
const server = createServer((req, res) => { let p = join(dist, new URL(req.url, 'http://x').pathname); if (existsSync(p) && statSync(p).isDirectory()) p = join(p, 'index.html'); if (!existsSync(p)) return res.writeHead(404).end(); res.writeHead(200, { 'content-type': types[extname(p)] || 'application/octet-stream' }).end(readFileSync(p)); });
await new Promise((r) => server.listen(0, r));
const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: Number(process.env.W || 1280), height: 900 } });
await page.goto(`http://localhost:${server.address().port}/`);
await page.waitForTimeout(800);
for (const id of process.argv.slice(2)) {
  const el = await page.$(`#${id}`);
  await page.evaluate(() => { document.querySelector('nav.top').style.position = 'static'; });
  await el.screenshot({ path: new URL(`./shot-${id}${process.env.W ? '-' + process.env.W : ''}.png`, import.meta.url).pathname });
  console.log('wrote', `site/shot-${id}.png`);
}
await browser.close();
server.close();

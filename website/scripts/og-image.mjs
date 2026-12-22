// Renders the share images and app icons into website/app and website/public:
//   node website/scripts/og-image.mjs   (after a build: it reuses the built fonts)
// The bars use the large-component benchmark, so run it again when bench/results change.
import { chromium } from 'playwright-core';
import { readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

const site = new URL('..', import.meta.url).pathname;
const out = join(site, 'out');
const chunks = join(out, '_next/static/chunks');

/** The built latin @font-face file for a family, as a data URL. */
function font(family) {
  for (const file of readdirSync(chunks).filter((f) => f.endsWith('.css'))) {
    const css = readFileSync(join(chunks, file), 'utf8');
    for (const block of css.match(/@font-face\s*{[^}]*}/g) ?? []) {
      // The latin subset: its unicode-range starts with U+00 to U+FF (minified to U+??).
      if (!new RegExp(`font-family:\\s*['"]?${family}['"]?[;}]`).test(block) || !/unicode-range:\s*U\+(\?\?|0+-0*FF)[,;}]/i.test(block)) continue;
      const url = block.match(/url\(([^)]+\.woff2)\)/)[1];
      return `data:font/woff2;base64,${readFileSync(join(chunks, url)).toString('base64')}`;
    }
  }
  throw new Error(`no built font for ${family}: build the site first`);
}

const bench = JSON.parse(readFileSync(join(site, 'generated/bench.json'), 'utf8'));
const dash = bench.suites.find((s) => s.name === 'dashboard').variants;
const rows = [
  ['react', dash.react.jsMs, 'plain'],
  ['react compiler', dash['react-compiler'].jsMs, 'rc'],
  ['react signal compiler', dash['signals+react-compiler'].jsMs, 'ours'],
];
const max = Math.max(...rows.map((r) => r[1]));
const logo = (size, stroke = '#ff7849') =>
  `<svg width="${size}" height="${size}" viewBox="0 0 32 32"><path d="M3 17c3.5 0 3.5-9 7-9s3.5 16 7 16 3.5-12 7-12" fill="none" stroke="${stroke}" stroke-width="3.2" stroke-linecap="round" stroke-linejoin="round"/><circle cx="27.5" cy="12" r="3.5" fill="${stroke}"/></svg>`;

const fonts = `
@font-face { font-family: Inter; src: url(${font('Inter')}) format('woff2'); font-weight: 100 900; }
@font-face { font-family: Mono; src: url(${font('JetBrains Mono')}) format('woff2'); font-weight: 100 900; }
* { margin: 0; box-sizing: border-box; }
body { background: #08090a; color: #f7f8f8; font-family: Inter, sans-serif; }`;

const card = `<!doctype html><html><head><style>${fonts}
.card { position: relative; width: 1200px; height: 630px; padding: 64px 72px; overflow: hidden;
  background: radial-gradient(60% 60% at 78% 0%, rgba(155, 140, 255, 0.16), transparent 70%), radial-gradient(40% 50% at 8% 12%, rgba(255, 120, 73, 0.10), transparent 70%), #08090a; }
.brand { display: flex; align-items: center; gap: 14px; font-size: 22px; font-weight: 510; color: #d0d6e0; }
h1 { margin-top: 56px; font-size: 92px; font-weight: 590; letter-spacing: -0.04em; line-height: 1.04; padding-bottom: 8px;
  background: linear-gradient(180deg, #fff 30%, rgba(255,255,255,0.62)); -webkit-background-clip: text; color: transparent; }
p { margin-top: 14px; font-size: 34px; font-weight: 510; letter-spacing: -0.02em; color: #d0d6e0; }
.bars { position: absolute; left: 72px; right: 72px; bottom: 64px; display: grid; grid-template-columns: repeat(3, 1fr); gap: 36px; font-family: Mono, monospace; }
.bars > div { display: grid; gap: 12px; }
.caption { position: absolute; left: 72px; bottom: 122px; font: 17px Mono, monospace; color: #62666d; }
.bars span { display: flex; justify-content: space-between; font-size: 19px; color: #8a8f98; }
.bars .ours span { color: #ff7849; }
.track { display: flex; gap: 5px; }
.track i { flex: 1; height: 8px; border-radius: 4px; background: rgba(255,255,255,0.06); }
.plain .track i.on { background: rgba(255,255,255,0.22); }
.rc .track i.on { background: rgba(255,255,255,0.38); }
.ours .track i.on { background: #ff7849; }
.by { position: absolute; right: 72px; top: 70px; font-size: 18px; color: #62666d; }
</style></head><body><div class="card">
<div class="brand">${logo(34)}Research prototype, open source</div>
<div class="by">by GeekyAnts</div>
<h1>React Signal Compiler</h1>
<p>Fine-grained updates for the React you already write</p>
<div class="caption">JavaScript execution time per update, large component</div>
<div class="bars">${rows
  .map(([name, ms, cls]) => {
    const on = Math.max(1, Math.round((ms / max) * 12));
    return `<div class="${cls}"><span><b style="font-weight:500">${name}</b>${ms.toFixed(2)} ms</span><div class="track">${Array.from({ length: 12 }, (_, i) => `<i class="${i < on ? 'on' : ''}"></i>`).join('')}</div></div>`;
  })
  .join('')}</div>
</div></body></html>`;

const icon = (size) => `<!doctype html><html><head><style>${fonts}
.icon { width: ${size}px; height: ${size}px; display: grid; place-items: center; background: #101113; }
</style></head><body><div class="icon">${logo(Math.round(size * 0.62))}</div></body></html>`;

const browser = await chromium.launch();
const shoot = async (html, width, height, ...paths) => {
  const page = await browser.newPage({ viewport: { width, height } });
  await page.setContent(html, { waitUntil: 'load' });
  await page.evaluate(() => document.fonts.ready);
  const png = await page.screenshot({ type: 'png' });
  for (const p of paths) writeFileSync(join(site, p), png);
  await page.close();
};
await shoot(card, 1200, 630, 'public/og.png');
await shoot(icon(180), 180, 180, 'app/apple-icon.png');
await shoot(icon(192), 192, 192, 'public/icon-192.png');
await shoot(icon(512), 512, 512, 'public/icon-512.png');
await browser.close();
console.log('wrote public/og.png, app/apple-icon.png, public/icon-192.png, public/icon-512.png');

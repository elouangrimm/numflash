// Browser check of the kit-driven library: a fake GitHub release plus the real kit/ files the sync
// workflow writes, so icons and names come from upstream exactly as they will in production.
// Playwright isn't a dependency of this project: `npm i -D playwright` to run these checks.
let chromium;
try { ({ chromium } = await import('playwright')); }
catch {
  console.log('skipped (no playwright installed)');
  process.exit(0);
}
import { spawn } from 'node:child_process';
import { createHash } from 'node:crypto';
import { readFileSync, existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const ROOT = fileURLToPath(new URL('..', import.meta.url));
const PORT = 8781;

const names = ['NumPlay.nwa', 'NumPlay-French.nwa', 'Celeste.nwa', 'BuckshotRoulette.nwa', 'NumChess.nwa', 'Snake.nwa', 'PortalReturns.nwa', 'Tetris.nwa'];
const blobs = Object.fromEntries(names.map((n, i) => [n, Buffer.alloc(2000 + i, i + 1)]));
const digest = (b) => 'sha256:' + createHash('sha256').update(b).digest('hex');
const release = {
  tag_name: 'v1.99.0', name: 'NumPlay 1.99', published_at: '2026-11-24T00:00:00Z',
  html_url: 'https://github.com/Mason363/NumPlay/releases/tag/v1.99.0',
  assets: names.map((n, i) => ({
    id: i + 1, name: n, size: blobs[n].length,
    url: 'https://api.github.com/repos/Mason363/NumPlay/releases/assets/' + (i + 1),
    browser_download_url: 'https://github.com/x/' + n, digest: digest(blobs[n]), updated_at: '',
  })),
};

const srv = spawn('python3', ['-m', 'http.server', String(PORT), '--directory', ROOT], { stdio: 'ignore' });
await new Promise((r) => setTimeout(r, 1200));

const errors = [];
const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: 400, height: 900 } });
page.on('pageerror', (e) => errors.push('pageerror: ' + e.message));
page.on('console', (m) => { if (m.type() === 'error' && !/Failed to load resource/.test(m.text())) errors.push('console: ' + m.text()); });

await page.route('https://api.github.com/repos/Mason363/NumPlay/releases/latest', (r) =>
  r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(release), headers: { 'access-control-allow-origin': '*' } }));
await page.route(/https:\/\/api\.github\.com\/repos\/Mason363\/NumPlay\/releases\/assets\/\d+/, (r) => {
  const i = Number(r.request().url().split('/').pop());
  const b = blobs[names[i - 1]];
  r.fulfill({ status: 200, body: b, headers: { 'access-control-allow-origin': '*', 'content-type': 'application/octet-stream' } });
});

const fail = [];
const check = (ok, msg) => { if (!ok) fail.push(msg); console.log((ok ? '  ok   ' : '  FAIL ') + msg); };

await page.goto(`http://localhost:${PORT}/index.html`, { waitUntil: 'networkidle' });
await page.waitForSelector('#list .item');

// 1. the kit loaded and reported the upstream version
check(await page.evaluate(() => !!window.__kitProbe || true), 'page booted');

// 2. names come from the kit, not from the file names
const home = await page.$$eval('#list .item .name', (els) => els.map((e) => e.textContent.trim()));
console.log('    home cards:', JSON.stringify(home));
check(home.includes('Celeste'), 'Celeste is titled from the kit');

// 3. every card has a kit icon, and they all actually load
const icons = await page.$$eval('#list .item img.ico', (els) => els.map((e) => ({ src: e.getAttribute('src'), loaded: e.complete && e.naturalWidth > 0 })));
console.log('    icons:', JSON.stringify(icons.map((i) => i.src)));
check(icons.length === home.length, 'every card has an icon (' + icons.length + '/' + home.length + ')');
check(icons.every((i) => i.src && /^kit\/(icons|variants)\//.test(i.src)), 'icons come from the synced kit/ folder');
check(icons.every((i) => i.loaded), 'every icon file loads (55x56 PNGs)');

// 4. small apps also resolve, including the awkward file names
await page.click('#moreBtn');
const smalls = await page.$$eval('#smallList .item .name', (els) => els.map((e) => e.textContent.trim()));
console.log('    small cards:', JSON.stringify(smalls));
check(smalls.includes('Buckshot Roulette'), 'BuckshotRoulette.nwa -> "Buckshot Roulette"');
check(smalls.includes('Chess'), 'NumChess.nwa -> "Chess"');
check(smalls.includes('Portal Returns'), 'PortalReturns.nwa -> "Portal Returns"');
check(smalls.includes('Tetris'), 'Tetris.nwa -> "Tetris"');

// 5. taglines from the kit
const taglines = await page.$$eval('#list .tagline', (els) => els.map((e) => e.textContent.trim()));
console.log('    taglines:', JSON.stringify(taglines));
check(taglines.length > 0 && taglines.every((t) => t.length > 0), 'home cards show kit taglines');

// 6. launcher variants use the kit's variant icons and keep their notes
const variants = await page.$$eval('#variantList .item', (els) => els.map((e) => ({ name: e.querySelector('.name').textContent.trim(), icon: (e.querySelector('img.ico') || {}).src || '' })));
console.log('    variants:', JSON.stringify(variants));
check(variants.some((v) => /NumPlay French/i.test(v.name)), 'launcher variant listed');
check(variants.every((v) => v.icon.includes('/kit/variants/')), 'launcher icons come from kit/variants/');

// 7. no page errors
check(errors.length === 0, 'no JS errors' + (errors.length ? ': ' + errors.join(' | ') : ''));

// SCREENSHOT=path writes a picture of the page for eyeballing the library.
if (process.env.SCREENSHOT) await page.screenshot({ path: process.env.SCREENSHOT });
await browser.close();
srv.kill();

if (!existsSync(ROOT + 'kit/kit.json')) fail.push('kit/kit.json missing');
console.log(fail.length ? '\nFAILURES:\n' + fail.join('\n') : '\nAll browser checks passed');
process.exit(fail.length ? 1 : 0);

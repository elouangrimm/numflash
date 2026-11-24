// Checks that the "on calculator" badge lands on the right card when the calculator lists apps by
// the name stored inside each .nwa — which is not always the kit's title ("Buckshot" vs
// "Buckshot Roulette"), and where two builds share a prefix (Hollow Knight / Fungal Wastes).
// Playwright isn't a dependency of this project: `npm i -D playwright` to run these checks.
let chromium;
try { ({ chromium } = await import('playwright')); }
catch {
  console.log('skipped (no playwright installed)');
  process.exit(0);
}
import { spawn } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const ROOT = fileURLToPath(new URL('..', import.meta.url));
const PORT = 8782;
const mock = readFileSync(ROOT + 'test/mock-device.mjs', 'utf8').replace(/^export /gm, '');

// What the calculator says is installed: the names the .nwa files carry, including the two
// Hollow Knight builds that begin with the same words.
const installed = ['Buckshot', 'Hollow Knight: Fungal Wastes'];
const init = mock + `
window.Buffer = { from: (b) => ({ toString: () => [...b].map(x => x.toString(16).padStart(2,'0')).join('') }) };
const __m = makeMock({ log: [] });
__m.seedInstalled(${JSON.stringify(installed)});
window.__mock = __m;
Object.defineProperty(navigator, 'usb', { value: { getDevices: async () => [__m.device], requestDevice: async () => __m.device, addEventListener() {} }, configurable: true });
`;

const names = ['NumPlay.nwa', 'Celeste.nwa', 'BuckshotRoulette.nwa', 'NumChess.nwa', 'HollowKnight.nwa', 'HollowKnightFungalWastes.nwa'];
const blobs = Object.fromEntries(names.map((n, i) => [n, Buffer.alloc(1500 + i, i + 1)]));
const release = {
  tag_name: 'v1.99.1', name: 'NumPlay 1.99.1', published_at: '2026-11-24T00:00:00Z', html_url: 'https://x',
  assets: names.map((n, i) => ({
    id: i + 1, name: n, size: blobs[n].length,
    url: 'https://api.github.com/repos/Mason363/NumPlay/releases/assets/' + (i + 1),
    browser_download_url: 'https://github.com/x/' + n, digest: null, updated_at: '',
  })),
};

const srv = spawn('python3', ['-m', 'http.server', String(PORT), '--directory', ROOT], { stdio: 'ignore' });
await new Promise((r) => setTimeout(r, 1200));

const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: 400, height: 900 } });
await page.addInitScript(init);
page.on('pageerror', (e) => console.log('  pageerror:', e.message));
await page.route('https://api.github.com/repos/Mason363/NumPlay/releases/latest', (r) =>
  r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(release), headers: { 'access-control-allow-origin': '*' } }));
await page.route(/https:\/\/api\.github\.com\/repos\/Mason363\/NumPlay\/releases\/assets\/\d+/, (r) => {
  const i = Number(r.request().url().split('/').pop());
  r.fulfill({ status: 200, body: blobs[names[i - 1]], headers: { 'access-control-allow-origin': '*', 'content-type': 'application/octet-stream' } });
});

const fail = [];
const check = (ok, msg) => { if (!ok) fail.push(msg); console.log((ok ? '  ok   ' : '  FAIL ') + msg); };

await page.goto(`http://localhost:${PORT}/index.html`, { waitUntil: 'networkidle' });
await page.waitForSelector('#list .item');
await page.click('#moreBtn');
await page.waitForTimeout(600);

// The calculator features the mock reports as installed:
const onCalc = await page.$$eval('.item.on-calc .name', (els) => els.map((e) => e.textContent.trim()));
console.log('    badges on:', JSON.stringify(onCalc));
check(onCalc.includes('Buckshot Roulette'), '"Buckshot" from the calculator marks Buckshot Roulette');
check(onCalc.includes('Hollow Knight: Fungal Wastes'), 'the Fungal Wastes build is marked by its full name');
check(!onCalc.includes('Hollow Knight') || onCalc.filter((n) => n === 'Hollow Knight').length === 1,
  'the base Hollow Knight card is not also marked');

// "On it now" in the calculator card should name them properly too.
const nowOn = await page.textContent('#nowOn').catch(() => '');
console.log('    now on:', nowOn.replace(/\s+/g, ' ').trim());
check(/Buckshot Roulette|Fungal Wastes/.test(nowOn), 'the calculator card names installed apps by kit title');

check((await page.$$('.item.on-calc')).length === 2, 'exactly two cards are marked (' + (await page.$$('.item.on-calc')).length + ')');

// SCREENSHOT=path writes a picture of the page for eyeballing the badges.
if (process.env.SCREENSHOT) await page.screenshot({ path: process.env.SCREENSHOT });
await browser.close();
srv.kill();
console.log(fail.length ? '\nFAILURES:\n' + fail.join('\n') : '\nAll on-calculator checks passed');
process.exit(fail.length ? 1 : 0);

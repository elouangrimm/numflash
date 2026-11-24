// Checks the kit mapping against real upstream data (test/fixtures, copied from
// Mason363/NumPlay: kit/kit.json, games/games.json, and the v1.24.24 release asset list).
// No network, no browser.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

// Minimal stand-ins for the browser APIs js/kit.js touches.
const store = new Map();
globalThis.localStorage = {
  getItem: (k) => (store.has(k) ? store.get(k) : null),
  setItem: (k, v) => store.set(k, String(v)),
  removeItem: (k) => store.delete(k),
};
const fixtures = new URL('./fixtures/', import.meta.url);
const served = new Map([
  ['kit/kit.json', new URL('kit.json', fixtures)],
  ['games/games.json', new URL('games.json', fixtures)],
]);
globalThis.fetch = async (url) => {
  const path = String(url);
  const file = served.get(path);
  if (!file) return { ok: false, status: 404 };
  const body = readFileSync(file, 'utf8');
  return { ok: true, status: 200, json: async () => JSON.parse(body), text: async () => body };
};

const kit = await import('../js/kit.js');
const kitJson = JSON.parse(readFileSync(new URL('kit.json', fixtures), 'utf8'));
const release = JSON.parse(readFileSync(new URL('assets.json', fixtures), 'utf8'));
const releaseAssets = release.assets;

// 1. loading
assert.equal(kit.gameFor('Celeste.nwa'), null, 'nothing resolves before the kit is loaded');
const loaded = await kit.loadKit();
assert.ok(loaded && Array.isArray(loaded.games) && loaded.games.length > 50, 'kit.json loaded');
assert.equal(loaded.version, kitJson.version, 'kit version comes from the file');
await kit.loadGames();

// 2. every game in the kit has the metadata the UI needs
for (const g of loaded.games) {
  assert.ok(g.id && typeof g.id === 'string', 'game has an id');
  assert.ok(g.title && typeof g.title === 'string', g.id + ' has a title');
  assert.ok(Number.isFinite(g.rank), g.id + ' has a rank');
}

// 3. release asset names resolve to kit games — the launcher builds are the only expected misses
const launchers = new Set(['NumPlay.nwa', 'NumPlay-Invisible.nwa', 'NumPlay-Matrices.nwa',
  'NumPlay-French.nwa', 'NumPlay-Chinese.nwa', 'NumPlay-Upsilon.nwa']);
const missed = releaseAssets.filter((name) => !kit.gameFor(name) && !launchers.has(name));
assert.deepEqual(missed, [], 'every non-launcher release asset maps to a kit game');

// 4. the awkward names, which the naive id/title match gets wrong
const cases = {
  'BuckshotRoulette.nwa': 'buckshot',
  'NumChess.nwa': 'chess',
  'PortalReturns.nwa': 'portal',
  'Tetris.nwa': 'tetris',
  'HollowKnightFungalWastes.nwa': 'hkfungal',
  'FourPlayers.nwa': 'fourplayer',
  'BindingOfIsaac.nwa': 'isaac',
  'PlantsVsZombies.nwa': 'pvz',
  'UniversalPaperclips.nwa': 'paperclips',
  'SpaceInvaders.nwa': 'invaders',
  'SuikaGame.nwa': 'suika',
  'TowerBlocks.nwa': 'towerblock',
  'UltimateTicTacToe.nwa': 'uttt',
  '2048.nwa': 'g2048',
  'NumBlocks.nwa': 'numblocks',
  'NumPowder.nwa': 'numpowder',
  'NumVisuals.nwa': 'numvisuals',
  'NumDash.nwa': 'numdash',
  'FinalEarth2.nwa': 'finalearth2',
  'SubwaySurfers.nwa': 'subway',
};
for (const [file, id] of Object.entries(cases)) {
  const g = kit.gameFor(file);
  assert.equal(g && g.id, id, file + ' -> ' + id + ' (got ' + (g && g.id) + ')');
}

// 5. launchers are not games
for (const name of launchers) assert.equal(kit.gameFor(name), null, name + ' is a launcher, not a game');

// 6. unknown files stay unknown instead of matching some random game
assert.equal(kit.gameFor('NotAGame.nwa'), null);
assert.equal(kit.infoFor('NotAGame.nwa'), null);

// 7. infoFor gives the library what it renders, and the icon path is the kit's
const celeste = kit.infoFor('Celeste.nwa');
assert.equal(celeste.title, 'Celeste');
assert.equal(celeste.icon, 'kit/icons/celeste.png');
assert.ok(celeste.tagline.length > 0, 'tagline present');
assert.ok(Number.isFinite(celeste.flash), 'flash size present');

// 8. paths are encoded, so an id with odd characters can't break the URL
assert.equal(kit.kitIcon('a b'), 'kit/icons/a%20b.png');
assert.equal(kit.variantIcon('NumPlay-Invisible'), 'kit/variants/NumPlay-Invisible.png');

// 9. the calculator's app-list names are recognised, though kit titles differ for a few games
//    ("Buckshot Roulette" in the kit vs "Buckshot" on the calculator). This drives the
//    "on calculator" badge, so a miss here would show the wrong state in the UI.
const inApp = JSON.parse(readFileSync(new URL('in-app-names.json', fixtures), 'utf8'));
const unrecognised = [];
for (const [file, shown] of Object.entries(inApp)) {
  if (launchers.has(file)) continue;   // launcher builds are named by LAUNCHERS, tested below
  if (!kit.matchesShownName(file, shown)) unrecognised.push(file + ' as "' + shown + '"');
}
assert.deepEqual(unrecognised, [], 'every known in-app name is recognised');

// and a name must not match an unrelated game
assert.equal(kit.matchesShownName('Celeste.nwa', 'Snake'), false);
assert.equal(kit.matchesShownName('Celeste.nwa', 'Nope'), false);
assert.equal(kit.matchesShownName('Celeste.nwa', '  '), false);
assert.equal(kit.matchesShownName('Tetris.nwa', 'TETRIS'), true, 'case does not matter');
assert.equal(kit.matchesShownName('ConnectFour.nwa', 'Connect 4'), true, 'figures match words');
assert.equal(kit.matchesShownName('FinalEarth2.nwa', 'Final Earth 2'), true, 'a leading "The" does not matter');

// 9b. two builds can share a prefix: the base game must win for its own name, and the
//     standalone "Fungal Wastes" build must win for its longer one. Picking the first match
//     would badge the wrong card on the calculator.
assert.ok(kit.shownNameScore('HollowKnight.nwa', 'Hollow Knight') >
  kit.shownNameScore('HollowKnightFungalWastes.nwa', 'Hollow Knight'),
  'the base game wins for "Hollow Knight"');
assert.ok(kit.shownNameScore('HollowKnightFungalWastes.nwa', 'Hollow Knight: Fungal Wastes') >
  kit.shownNameScore('HollowKnight.nwa', 'Hollow Knight: Fungal Wastes'),
  'the Fungal Wastes build wins for its full name');
assert.equal(kit.shownNameScore('Celeste.nwa', 'Snake'), 0, 'unrelated names score zero');

// 10. save scripts map back to a game (from games/games.json)
assert.equal(kit.gameForSave('celeste_saves.py').id, 'celeste');
assert.equal(kit.gameForSave('hollowknight_saves.py').id, 'hollowknight');
assert.equal(kit.gameForSave('nope.py'), null);

console.log('kit: ' + loaded.games.length + ' games, ' + releaseAssets.length + ' release assets, ' +
  Object.keys(cases).length + ' mapped names, ' + launchers.size + ' launchers');

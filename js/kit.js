// Game names, taglines and icons, read from upstream NumPlay's generated "kit" branch — the same
// files NumPlay Studio reads (see "Sync NumPlay Assets"). Nothing is extracted from .nwa files here.
//
//   kit/kit.json            every game: id, title, tagline, credit, rank, flash size, xl, alone…
//   kit/icons/<id>.png      55x56 app icon, as the calculator shows it
//   kit/variants/<v>.png    the launcher's own icons (NumPlay, Invisible, Matrices)
//   games/games.json        each game's save scripts and its own .nwa name
//
// The sync workflow copies these into kit/ in this repo; Vercel serves them as plain static files.
// Both fetches fall back to the upstream raw URL, so the app still works if a copy is missing.

const UPSTREAM = 'https://raw.githubusercontent.com/Mason363/NumPlay/';
const FALLBACK_KIT = UPSTREAM + 'kit/';
const FALLBACK_GAMES = UPSTREAM + 'main/games/';
const KIT_KEY = 'numflash.kit.v1';
const GAMES_KEY = 'numflash.games.v1';

let kit = null;             // kit/kit.json
let games = null;           // games/games.json (upstream games/games.json)
let base = '';              // where the local kit copy is served from
let index = new Map();      // asset file name (lower case) -> kit game

/** Where the synced files live, with a trailing slash. VITE_KIT_BASE points them elsewhere without a rebuild. */
function baseUrl() {
  if (base) return base;
  const override = (typeof import.meta !== 'undefined' && import.meta.env && import.meta.env.VITE_KIT_BASE) || '';
  base = (override || 'kit/').replace(/\/*$/, '/');
  return base;
}
const gamesUrl = () => baseUrl().replace(/kit\/$/, 'games/');

/** Fetch one file, trying the local copy first and upstream second. Null when neither has it. */
async function fetchFirst(urls) {
  for (const url of urls) {
    try {
      const res = await fetch(url, { cache: 'no-cache' });
      if (res.ok) return res;
    } catch { /* try the next one */ }
  }
  return null;
}

// ---- offline copies ------------------------------------------------------------------------------
function readCached(key) {
  try {
    const raw = localStorage.getItem(key);
    if (!raw) return null;
    return JSON.parse(raw);
  } catch { return null; }
}
function writeCached(key, value) {
  try { localStorage.setItem(key, JSON.stringify(value)); } catch { /* storage full */ }
}

// ---- loading -------------------------------------------------------------------------------------
/**
 * kit/kit.json, with a copy kept in localStorage so names and icons still work offline.
 * Resolves to null only when the kit has never been fetched and the network is gone.
 */
export async function loadKit() {
  if (kit) return kit;
  const cached = readCached(KIT_KEY);
  const res = await fetchFirst([baseUrl() + 'kit.json', FALLBACK_KIT + 'kit.json']);
  let fresh = null;
  if (res) { try { fresh = await res.json(); } catch { fresh = null; } }
  if (fresh && Array.isArray(fresh.games)) {
    kit = fresh;
    writeCached(KIT_KEY, fresh);
  } else if (cached && Array.isArray(cached.games)) {
    kit = cached;
  }
  if (kit) indexFiles();
  return kit;
}

/**
 * games/games.json: which game keeps which save script. Optional — without it the save list
 * falls back to plain file names.
 */
export async function loadGames() {
  if (games) return games;
  const cached = readCached(GAMES_KEY);
  const res = await fetchFirst([gamesUrl() + 'games.json', FALLBACK_GAMES + 'games.json']);
  let fresh = null;
  if (res) { try { fresh = await res.json(); } catch { fresh = null; } }
  games = Array.isArray(fresh) ? fresh : (Array.isArray(cached) ? cached : []);
  if (Array.isArray(fresh)) writeCached(GAMES_KEY, fresh);
  if (kit) indexFiles();
  return games;
}

// ---- asset name -> kit game ----------------------------------------------------------------------
// NumPlay publishes each game under its own .nwa name (Celeste.nwa, BuckshotRoulette.nwa,
// NumChess.nwa…), which is not always the game's id. games.json's "app" and the kit's "alone" give
// that name for the games that ship on their own; the rest fall back to id and title.
const norm = (s) => String(s || '').toLowerCase().replace(/[^a-z0-9]/g, '');
const stripThe = (s) => s.replace(/^the/, '');
const stripNum = (s) => s.replace(/^num/, '');
const near = (a, b) => a.length >= 4 && b.length >= 4 && (a.startsWith(b) || b.startsWith(a));
const DIGITS = ['zero', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine'];
/**
 * A name reduced to what identifies it: "Connect 4" and "Connect Four" agree, and so do
 * "The Final Earth 2" and "Final Earth 2". The kit's titles and the names inside the .nwa files
 * were written by different hands for the same app, so this has to be forgiving.
 */
const squish = (s) => stripThe(stripNum(norm(s))).replace(/[0-9]/g, (d) => DIGITS[+d]);

/**
 * Whether the calculator's app list name belongs to this asset. Used to put the "on calculator"
 * badge on the right card, so a kit title that differs slightly from the app's own name still
 * has to match.
 *
 * Two different apps can share a prefix ("Hollow Knight" and "Hollow Knight: Fungal Wastes" are
 * separate .nwa files), so callers score every asset and keep the best instead of taking the
 * first that matches — see shownNameScore.
 */
export function matchesShownName(assetName, shownName) {
  return shownNameScore(assetName, shownName) > 0;
}

/**
 * How well an asset's own name matches what the calculator lists. 0 means unrelated.
 * An exact match always beats a prefix, which is what keeps a base game ahead of its
 * "…: Extra Levels" sibling.
 */
export function shownNameScore(assetName, shownName) {
  const shown = squish(shownName);
  if (!shown) return 0;
  const file = squish(String(assetName).replace(/\.nwa$/i, ''));
  if (file === shown) return 1000;
  const game = gameFor(assetName);
  const title = game ? squish(game.title) : '';
  if (title && title === shown) return 900;
  let best = 0;
  for (const name of [file, title]) {
    if (!name) continue;
    if (near(name, shown)) best = Math.max(best, 400 + Math.min(name.length, shown.length));
    // A partial match only counts when most of the shorter name is shared, so that one stray
    // letter ("Celeste" vs "Snake" share an "e") can never look like a match.
    else if (longestCommon(name, shown) >= Math.min(name.length, shown.length) * 0.6) best = Math.max(best, longestCommon(name, shown));
  }
  return best;
}

/** Longest run of characters the two share, used to rank partial matches. */
function longestCommon(a, b) {
  let best = 0;
  for (let i = 0; i < a.length; i++) {
    for (let j = 0; j < b.length; j++) {
      let k = 0;
      while (a[i + k] && a[i + k] === b[j + k]) k++;
      if (k > best) best = k;
    }
  }
  return best;
}

function indexFiles() {
  index = new Map();
  const byId = new Map(kit.games.map((g) => [g.id, g]));
  for (const g of kit.games) {
    if (g && g.alone && g.alone.file) index.set(String(g.alone.file).toLowerCase(), g);
  }
  for (const e of games || []) if (e.app && byId.get(e.id)) index.set(String(e.app).toLowerCase(), byId.get(e.id));
}

/** The kit's game for one release asset, or null when the file isn't one of NumPlay's games. */
export function gameFor(assetName) {
  if (!kit) return null;
  const fileName = String(assetName || '');
  const known = index.get(fileName.toLowerCase());
  if (known) return known;

  const n = norm(fileName.replace(/\.nwa$/i, ''));
  const nThe = stripThe(n);
  const nNum = stripNum(n);
  const list = kit.games;

  const idHit = (key) => (key && list.find((g) => norm(g.id) === key)) || null;
  const direct = idHit(n) || idHit(nThe) || idHit(nNum) || idHit(stripThe(nNum));
  if (direct) return direct;

  for (const g of list) {
    const t = norm(g.title);
    if (t === n || stripThe(t) === nThe || stripNum(t) === nNum) return g;
  }
  // "HollowKnightFungalWastes" -> "Hollow Knight: Fungal Wastes", only when exactly one game fits.
  const loose = list.filter((g) => near(n, norm(g.id)) || near(n, norm(g.title)) || near(nNum, stripNum(norm(g.id))));
  return loose.length === 1 ? loose[0] : null;
}

/** The game that keeps a save script ("celeste_saves.py"), or null. */
export function gameForSave(scriptName) {
  const want = String(scriptName || '').toLowerCase();
  for (const g of games || []) {
    if ((g.records || []).some((r) => String(r).toLowerCase() === want)) return g;
  }
  return null;
}

// ---- what the library shows -------------------------------------------------------------------------
/** Name, icon and tagline for an asset, or null when the kit doesn't know the file. */
export function infoFor(assetName) {
  const g = gameFor(assetName);
  if (!g) return null;
  return {
    title: g.title || '',
    tagline: g.tagline || '',
    credit: g.credit || '',
    rank: typeof g.rank === 'number' ? g.rank : 99,
    flash: typeof g.flash === 'number' ? g.flash : null,
    xl: !!g.xl,
    icon: kitIcon(g.id),
  };
}

/** kit/icons/<id>.png — the icon NumPlay Studio shows, generated by upstream. */
export function kitIcon(id) {
  if (!id) return '';
  return baseUrl() + 'icons/' + encodeURIComponent(id) + '.png';
}

/** The launcher's own icon, kit/variants/<v>.png. */
export function variantIcon(variant) {
  if (!variant) return '';
  return baseUrl() + 'variants/' + encodeURIComponent(variant) + '.png';
}

/** The NumPlay version the kit was generated for, ex: "1.24.24". */
export function kitVersion() {
  return (kit && kit.version) || '';
}

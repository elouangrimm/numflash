// What NumFlash knows about NumPlay's files that isn't per-game metadata.
//
// Game names, taglines and icons come from upstream's kit (js/kit.js) — don't add them here.
// This file only holds things no upstream file publishes: which launcher builds exist and what
// they look like, how big "big" is, and the order of the home screen.

export const BIG_BYTES = 1048576;

// Big games install on their own: one of them (or NumPlay) at a time. NumPlay first, then the favourites.
export const BIG_ORDER = [
  'NumPlay.nwa', 'Celeste.nwa', 'ChampionIsland.nwa', 'HollowKnight.nwa',
  'Undertale.nwa', 'FinalEarth2.nwa', 'NumPowder.nwa',
];

/**
 * NumPlay itself, in the shapes NumPlay publishes it. These are launcher builds, not games, so the
 * kit has no entry for them beyond their icon (kit/variants/). `variant` names that icon;
 * `shownAs` is the name the calculator's app list shows, which is how NumFlash recognises it.
 */
export const LAUNCHERS = {
  'NumPlay.nwa': {
    variant: 'NumPlay', shownAs: 'NumPlay',
    tagline: 'Every NumPlay game in one app',
  },
  'NumPlay-Invisible.nwa': {
    variant: 'NumPlay-Invisible', shownAs: ' ',
    note: 'NumPlay in disguise: a blank white icon with no name, so it looks like an empty spot on the calculator’s home screen. It is the same app with the same saves.',
  },
  'NumPlay-Matrices.nwa': {
    variant: 'NumPlay-Matrices', shownAs: 'Matrices',
    note: 'NumPlay in disguise: it shows up as a math app called “Matrices”. It is the same app with the same saves.',
  },
  'NumPlay-French.nwa': {
    variant: 'NumPlay', shownAs: 'NumPlay',
    tagline: 'NumPlay in French',
  },
  'NumPlay-Chinese.nwa': {
    variant: 'NumPlay', shownAs: 'NumPlay',
    tagline: 'NumPlay in Chinese',
  },
  'NumPlay-Upsilon.nwa': {
    variant: 'NumPlay', shownAs: 'NumPlay',
    tagline: 'Only for calculators running Upsilon (N0110/N0115)',
  },
};

export const isNumPlayVariant = (name) => /^NumPlay-.+\.nwa$/i.test(String(name));
export const launcherFor = (name) => LAUNCHERS[name] || null;

const BIG_SET = new Set(BIG_ORDER.map((n) => n.toLowerCase()));

/** 'big': takes the whole extra-apps area (NumPlay, its versions, big games). 'small': can go next to others. */
export function roleOf(asset) {
  const n = asset.name.toLowerCase();
  if (BIG_SET.has(n) || isNumPlayVariant(asset.name)) return 'big';
  return (asset.size || 0) >= BIG_BYTES ? 'big' : 'small';
}

/** Home screen: NumPlay and the big games, in order. */
export function homeBig(assets) {
  const byName = new Map(assets.map((a) => [a.name.toLowerCase(), a]));
  const out = [];
  for (const n of BIG_ORDER) if (byName.has(n.toLowerCase())) out.push(byName.get(n.toLowerCase()));
  // a new big game that this list doesn't know yet still shows up on the home screen
  for (const a of assets) if (roleOf(a) === 'big' && !isNumPlayVariant(a.name) && !out.includes(a)) out.push(a);
  return out;
}

// ---- saves -------------------------------------------------------------------------------------
// Python scripts that come with every calculator.
export const DEFAULT_SCRIPTS = new Set(['mandelbrot.py', 'polynomial.py', 'parabola.py', 'squares.py']);

/** Which calculator records NumFlash backs up: Python scripts, except the ones every calculator has. */
export const isBackupName = (name) => /\.py$/i.test(String(name)) && !DEFAULT_SCRIPTS.has(String(name).toLowerCase());

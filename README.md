# numflash
A mobile-first game flasher PWA for the Numworks calculator, featuring NumPlay games

## Where app names and icons come from

Nothing about individual games is hard-coded here, and no `.nwa` file is ever unpacked to find out
what it is. NumPlay already publishes that information on its `kit` branch:

| Synced file | What NumFlash uses it for |
| --- | --- |
| `kit/kit.json` | every game's id, title, tagline, rank and flash size |
| `kit/icons/<id>.png` | the 55×56 app icon, exactly as the calculator draws it |
| `kit/variants/<v>.png` | the launcher's own icons (NumPlay, Invisible, Matrices) |
| `games/games.json` | which game keeps which save script (for the Saves list) |

`.github/workflows/sync-numplay.yml` copies those into `kit/` and `games/` on a schedule
(Mon/Wed/Fri), verifies that every game in `kit.json` has its icon, and commits any change. It only
takes `kit.json`, `icons/` and `variants/` from the kit branch — not the 150 MB of link objects,
ports and screenshots the Studio needs. A full sync is about 600 KB.

The site is deployed from the repository root, so `kit/` and `games/` are served as plain static
files by Vercel. To publish a fresh sync immediately instead of waiting for the schedule, open the
workflow on GitHub and choose **Run workflow**.

### Which release file is which game

NumPlay publishes each game under its own `.nwa` name, which is not always the game's id:
`BuckshotRoulette.nwa` is the game `buckshot`, `NumChess.nwa` is `chess`, `2048.nwa` is `g2048`.
`js/kit.js` resolves a file name to a kit game using the names upstream publishes — `games.json`'s
`app` field and the kit's `alone` entry — before falling back to the id and title, so no table of
aliases is maintained here.

The NumPlay launcher builds themselves (`NumPlay.nwa` and its language and disguise variants) are
not games, so they are described in `js/apps-meta.js` instead.

### When a sync hasn't run

`js/kit.js` keeps the last `kit.json` and `games.json` in `localStorage` and falls back to the
upstream raw URLs, so a clone without a `kit/` folder still shows names and icons, and the app still
works offline from the service worker's copy.

## Running it

Serve the folder with any static server — the app is plain ES modules, no build step:

```sh
python3 -m http.server 8000
```

`node scripts/fetch-wasm.mjs` downloads the two WebAssembly tools (`ld`, `objcopy`) that NumFlash
needs to link apps; without them the app shows a one-time setup box and can still browse the library.

## Tests

```sh
npm test                     # kit mapping, plus the linker/flash tests
```

`test/kit.mjs` checks the mapping against real upstream files in `test/fixtures/`, including the
awkward asset names and the two Hollow Knight builds that share a prefix.

Two browser checks need Playwright (`npm i -D playwright`); they skip when it isn't installed:

```sh
node test/kit-ui.mjs         # the library draws with kit names, taglines and icons
node test/kit-oncalc.mjs     # the "on calculator" badge lands on the right card
```

All proprietary wasm and js files used for flashing are Copyright Numworks and are not part of the rest of the repo's license.

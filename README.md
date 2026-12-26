# Wumble Wilds

A bright, cel-shaded, open-world creature-catching and base-building game for young children. Made by OneDadStudios.

**Play:** https://tryagainfpv.github.io/wumble-wilds/

Needs a computer with an Xbox controller. Click once on the page to turn the sound on, then press A.

## Working on it

- No build step: the page at the root runs straight from `index.html` and `js/`. Push to `main` and Pages updates.
- `CONTRACT.md` explains how the parts fit together, and `LONGER.md` how the Home Tree, battles and bosses are balanced. `js/data.js` holds every creature, job, move and building piece.
- `npm install`, then `node tools/check.mjs` starts the game headlessly and reports errors (needs Chrome).
- `node tools/build.mjs` makes a single-file copy at `dist/index.html`.

three.js is included under the MIT licence.

# Leniacorpus

A field guide to the creatures of [Lenia](https://chakazul.github.io/lenia.html): a fast simulator, a directory of known and newly found creatures, trees of similarity, and the traits they share.

Open `index.html` in a browser. There is nothing to install or build.

## What is in it

| Path | Purpose |
|---|---|
| `index.html`, `src/` | The site. Plain scripts, no framework. |
| `src/core.js` | Rules, pattern format, scaling, and the reference simulator. Used by the site and by the search. |
| `src/gpu.js` | The WebGL2 simulator, with a fallback to `core.js`. Also measures position, size and growth. |
| `src/measure.js` | The definition of a creature and of every trait. All thresholds are in `K` at the top. |
| `src/describe.js` | Trait tags and the naming scheme. |
| `data/catalogue.js` | The generated catalogue. |
| `data/upstream/` | Bert Chan's directory, unmodified, with its licence. |
| `tools/` | Measuring, calibration, search, scale tests and the catalogue build. |

Definitions, thresholds and test results are on the site's Methods page.

## Keys in Observe

Space play or pause, `.` step, `R` restart, `F` follow, `V` change the main view, `+` and `-` zoom, `[` and `]` previous and next creature, `/` search.

## Rebuild or extend the catalogue

Needs Node 20 or later. Results are kept in `work/`, and the measuring, search and scale steps resume where they stopped.

```bash
node tools/measure-upstream.js          # measure Chan's creatures
node tools/calibrate.js                 # learn what "same creature" means
node tools/search.js 480 1              # search for 480 seconds, seed 1
node tools/ladder.js upstream           # redraw at other scales
node tools/ladder.js finds
node tools/build-catalogue.js 300       # write data/catalogue.js with up to 300 new species
npm test
```

`test/gpu.html` compares the GPU simulator and its measurements with the reference ones in your browser, and times a step.

## Credits

Lenia and the original creatures, names and classification are by Bert Wang-Chak Chan, MIT licence (`data/upstream/LICENSE-Lenia.md`). Alegreya is under the SIL Open Font License (`assets/fonts/OFL.txt`).

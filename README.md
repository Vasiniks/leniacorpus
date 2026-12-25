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
| `src/partners.js` | What the channels of a creature are to each other, found by running each without the others. |
| `src/clades.js` | The classification key: its characters, and how a creature is placed. |
| `src/mechanism.js` | The test for guns, emitters, puffers, replicators and endless growth. |
| `data/catalogue.js`, `data/multichannel.js`, `data/mechanisms.js` | The generated catalogue, its creatures of several channels, and the list of mechanisms. |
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
node tools/found.js                     # measure Chan's multichannel finds (copy Python/found/22*.json and 23*.json into work/found/)
node tools/search-multi.js 900 1        # breed creatures of several channels
node tools/search-multi.js 900 1 two    # breed two-channel creatures only
node tools/vet-multi.js                 # replay, disturb, redraw, and test their channels
node tools/confirm-multi.js             # replay for the full watch; then vet again until nothing is left
node tools/ladder-multi.js              # redraw them at other scales
node tools/build-catalogue.js 300 800 800  # write the catalogue: new species, Chan's multichannel finds, bred multichannel
node tools/mechsearch.js 8 1             # search for mechanisms for 8 minutes, seed 1
python3 tools/gunhunt.py 600 1 1 both   # hunt for guns on an Apple GPU (needs mlx, numpy, scipy)
python3 tools/gunclimb.py 600 2 work/guns-1.pkl  # breed one family of six-kernel finds
node tools/gunparts.js                  # steady, circling and straight-moving creatures to build guns from
python3 tools/gunpair.py 600 1 round    # hunt for two-channel guns: one creature drives a channel that carries gliders
node tools/gunpair-check.js 3 400 1 0 work/gunpair-1.json  # put its finds through the test Gosper's gun passes
node tools/build-mechanisms.js          # test them again and write data/mechanisms.js
node tools/found-mech.js                # try Chan's multichannel patterns that are not creatures
node tools/build-mechanisms-multi.js    # test them again and write data/multichannel-mechanisms.js
node tools/confirm-mech-multi.js        # run each for longer and drop any whose verdict changes
node tools/clades.js 24                  # grow the classification key, test it and write data/clades.js (run after every catalogue build)
python3 tools/gunstamp.py 600 13         # hunt for three-channel guns: a circling creature stamps gliders against a still one
npm test
```

`test/gpu.html` compares the GPU simulator and its measurements with the reference ones in your browser, and times a step.

## Credits

Lenia and the original creatures, names and classification are by Bert Wang-Chak Chan, MIT licence (`data/upstream/LICENSE-Lenia.md`). So are the unnamed two- and three-channel finds in `data/multichannel.js` marked `found`, which come from `Python/found` in Chan's repository; only their new names are from here. The expanding emitter Scaturigo crescens fires a glider taken from Chan's Mother ship, a three-channel pattern on the [Lenia demo page](https://chakazul.github.io/lenia-CE/lenia.html). Alegreya is under the SIL Open Font License (`assets/fonts/OFL.txt`).

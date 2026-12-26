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
| `data/guns.js` | Guns of four to six channels assembled from creatures, with the tests each one passed. |
| `data/upstream/` | Bert Chan's directory, unmodified, with its licence. |
| `tools/` | Measuring, calibration, search, scale tests and the catalogue build. |

Definitions, thresholds and test results are on the site's Methods page.

## Keys in Observe

Space play or pause, `.` step, `R` restart, `F` follow, `V` change the main view, `B` switch between wrapping and borderless edges, `+` and `-` zoom, `[` and `]` previous and next creature, `/` search.

## Rebuild or extend the catalogue

Needs Node 20 or later. Results are kept in `work/`, and the measuring, search and scale steps resume where they stopped.

```bash
node tools/measure-upstream.js          # measure Chan's creatures
node tools/calibrate.js                 # learn what "same creature" means
node tools/search.js 480 1              # search for 480 seconds, seed 1
node tools/search.js 1200 2 work/finds.json big  # large, intricate bodies only, in a dish of 256
node tools/resettle.js                  # let large finds that were still changing run on, and enter what they settle into
node tools/ladder.js upstream           # redraw at other scales
node tools/ladder.js finds
node tools/found.js                     # measure Chan's multichannel finds (copy Python/found/22*.json and 23*.json into work/found/)
node tools/search-multi.js 900 1        # breed creatures of several channels
node tools/search-multi.js 900 1 two    # breed two-channel creatures only
node tools/search-multi.js 900 1 many   # breed creatures of four to six channels
node tools/search-multi.js 600 1 many six  # aim at six channels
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
node tools/longevity.js list               # list every creature without a long-watch verdict (or those in a file of candidates)
python3 tools/longevity.py                 # watch them for 1,000 time units on an Apple GPU
node tools/longevity.js judge              # keep the verdicts; the next catalogue build uses them
node tools/gunparts.js clock               # still creatures and beating creatures, for the six-channel guns
node tools/gunparts.js still && python3 tools/gunclock.py hold 0 1  # keep only still creatures that never drift
python3 tools/gunclock.py stamps 420 21    # find stamps that leave one glider when pressed once
python3 tools/gunclock.py guns 780 21 work/gunclock-stamps-21.json  # assemble whole machines and count what they fire
node tools/build-guns.js 9 work/gunclock-guns-21.json  # prove them and write data/guns.js
node tools/clocks.js && python3 tools/clocks.py  # which creatures keep time at any speed
GLIDERS=1 python3 tools/gunclock.py firm 240 42 work/gunclock-stamps-21.json  # breed stamps that bear being nudged
node tools/revolver.js single 11 work/gunclock-firm-42.json && python3 tools/gunrun.py work/gunrun-in.json work/gunrun-single.json 5.3 192 0 30  # one barrel, one distant clock
node tools/revolver.js many work/gunrun-single.json 5   # several barrels round one clock (run with gunrun.py)
node tools/revolver.js meet work/gunrun-single.json 17:d 1  # aim two barrels so that their gliders meet (run with gunrun.py)
node tools/revolver.js more work/gunrun-pos.json work/gunrun-meet2.json 17:d:meet:3:-10  # add barrels to a pair whose gliders already merge (run with gunrun.py)
node tools/revolver.js fine 6 work/gunclock-firm-46.json  # the same barrels on a finer grid (run with gunrun.py on a dish of 336)
node tools/whatshot.js work/gunrun-single.json 17:d     # what does it really fire?
node tools/revolver.js near 20 0.03 1 work/gunrun-single.json 17:d && python3 tools/bothgrids.py 5.3  # variations of one stamp, ranked on both grids
node tools/revolver.js lean s24:d:four,o18:d:pair      # proved guns without a gate channel: five channels, or four (run with gunrun.py)
node tools/revolver.js fast 'lean:s24:d:four|0.8' d3,d4  # the same guns with a faster clock (run with gunrun.py)
node tools/revolver.js eight 'lean:o17:d:four|0.8' d 72 45,135,225,315  # eight barrels on a wider ring (run with gunrun.py on a dish of 400)
node tools/revolver.js pairs 'lean:b:17:d:meet:3:-10|0.8' 32 3  # two or four merging pairs round one clock (run with gunrun.py on a dish of 400)
python3 tools/sharedrule.py 1500 wide                  # rules under which one creature beats and another sits still
ONE=1 STENCILS='13,13;15,15' python3 tools/gunclock.py stamps 540 81  # stamps shaped by one still creature; GRID=20 works on the finer grid
node tools/revolver.js three work/gunclock-firm-82.json 3,8  # three channels: clock and stencil share one (run with gunrun.py)
python3 tools/gunpress.py 900 92                       # two channels: no stamp; the clock itself presses the paper
node tools/revolver.js designs                         # plain arrangements: one barrel, a fan of three, barrels side by side (run with gunrun.py)
node tools/noisy.js list                               # eight noisy starts for every listed gun; the header says how to run and judge them
node tools/revolver.js prove work/revolver-list.json    # the full test; then node tools/build-guns.js 0 to list what passed
python3 tools/glidermeet.py work/shot-LG01.json         # what happens when two gliders meet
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

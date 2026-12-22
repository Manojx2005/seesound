# Chord model

A small trained network that scores chords for the live tracker and the Learn tab's file charts
(`src/sound/harmony/chordModel.js`, weights in `src/sound/harmony/chordModel.json`). It replaces the hand-written
chord templates as the main evidence; the template scores still count a little (`MODEL_MIX.ruleBlend`) because
they read clean tones and low bass well. Pass `learned: null` to `createHarmonyAnalysis` / `createHarmonyTracker`
/ `trackFile` to score with the rules alone.

**Input**: the last 12 analysis frames (1.2 s, 10 frames a second) of `semitoneSpectrum` (`spectrum.js`): the
strongest magnitude in each semitone from C2 to B6 on a log scale relative to the frame's maximum, plus loudness.
It only looks back, so live listening and file charts use the same model.

**Output**: 37 classes, `root * 3 + (major, minor, dim)` and 36 = no chord. Sevenths count as their triad.

## Rebuilding

The recordings belong to their owners: keep every audio folder outside git.

```sh
# 1. Training songs with timed chord labels (finds each recording on YouTube by title and length):
node scripts/chord-model/build-set.mjs <out>/train    data/progressions/raw/isophonics
node scripts/chord-model/build-set.mjs <out>/train    data/progressions/raw/uspop2002
node scripts/chord-model/build-set.mjs <out>/train-bb data/progressions/raw/McGill-Billboard
#    Songs with untimed chord sheets go in folders with labels.json { title, sheet: [class ids], firstTime, hop }.

# 2. Train (fits each song's label timing, drops songs whose recording does not match, aligns untimed sheets):
python scripts/chord-model/train.py <out>/train <out>/train-bb <out>/train-sheets --align-model <previous model.json>

# 3. Pack for the app (int8 weights, ~300 KB) and check it on the held-out songs before shipping:
node scripts/chord-model/pack-model.mjs <model.json from train.py> src/sound/harmony/chordModel.json
node eval/real_chords_batch.mjs <held-out songs>
```

`--align-model` lines untimed sheets up with an earlier model's probabilities instead of note templates (far fewer
songs dropped); the sheet's chord order still decides every label.

## Shipped model (2026-12-22, v6, 256 hidden units)

Chord score on the 27 held-out U-FRET songs, against the v4 model it replaces (same analysis code):

| Condition | v4 | v6 |
|---|---|---|
| Live | 87.9% | 88.3% |
| Live, cheap phone mic | 87.6% | 88.3% |
| File | 88.1% | 88.5% |
| File, cheap phone mic | 87.8% | 88.5% |

Song by song (live) the phone gain is +0.7 points (95% interval +0.2 to +1.3); the clean gain, +0.4, is within noise.
With the old mix (weight 0.25, ruleBlend 0.3) it scored about 0.2 higher but read a plain held A minor as F major, so
the mix moved to weight 0.2, ruleBlend 0.4. It does about 1.8 times the multiplications per frame.

## Data used for the v4 model (2026-12-16)

| Source | Songs kept | Labels |
|---|---|---|
| Isophonics (Beatles, Queen, Carole King, Zweieck) | 215 | expert, timed |
| USPOP2002 | ~110 | expert, timed |
| U-FRET chord sheets (Japanese pop), recordings found by search | ~140 | sheet order, aligned to the audio |

Held out for testing: 27 other U-FRET songs (never trained on). Chord score on them (file mode,
`eval/real_chords_batch.mjs`): rules 76.8%, model 88.2%. See `eval/reports/chords.md`.

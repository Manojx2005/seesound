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

## Fine-tuning on openly licensed music

The songs v6 learned from are not kept with the project, so this second route starts from the shipped weights and trains
on open recordings, in plain JavaScript (no Python, no install). It never writes the shipped file.

```sh
D=<folder outside the repository>
node scripts/chord-model/fetch-open.mjs $D                    # lists sizes and licences; --yes downloads, after the owner agreed
node scripts/chord-model/zip-stream.mjs $D/<set>/<file>.zip $D/<new folder>       # once per archive
node scripts/chord-model/open-sets.mjs $D/songs.json --guitarset <dir> --winterreise <dir> --aam <dir>
node scripts/chord-model/open-features.mjs $D/songs.json $D/features
node scripts/chord-model/train.mjs $D/features $D/run
node scripts/chord-model/select.mjs $D/songs.json $D/run $D/chosen.json           # tuning songs only
node scripts/chord-model/compare.mjs $D/songs.json $D/chosen.json                 # test songs: once, at the end
node scripts/chord-model/held-triads.mjs $D/chosen.json
```

`trial-set.mjs` renders a practice set to try all of this without recordings (`--choco <dir>` renders the chart benchmark).

- **Splits** are fixed in `open-sets.mjs`: GuitarSet by player (player 00 is every clip of `real_charts.json`, so it is
  never trained on), Winterreise by song (both singers together), AAM by song. Different GuitarSet players do play the
  same pieces, so its test is of a new player, not of new music.
- **Phones.** The app's "Cheap phone mic" always has the same room and noise. Training uses random phones and keeps that
  one, and a second one, for testing (`augment.mjs`).
- **Not forgetting.** The new model is held to v6's answers on the clean version of what it hears and to v6's weights,
  and can be mixed back towards v6 (`train.mjs`, `select.mjs`).
- The label readers were run on the real GuitarSet and Winterreise archives. AAM was never downloaded, so its reader is untried.
- Winterreise has other versions of its recordings under the same file names (`03_ExtraMaterial`); only the main ones are read.
  The singer SC06 is CC BY-NC-ND in its own licence file, so those recordings are tested on and never trained on.
- Results: [`eval/reports/chord_finetune.md`](../../eval/reports/chord_finetune.md). The 27 held-out songs are no longer available to the team.

### When a new model may replace the shipped one (fixed before training)

1. On every set of real recordings, clean and cheap phone, live and file: the mean change is not below zero, and its 95%
   interval does not reach below −1 point.
2. On at least one of them the whole interval is above zero.
3. The 27 held-out songs are among those sets. Without them nothing shows that it still reads real pop, and v6 stays.
4. `held-triads.mjs` finds no chord newly wrong, and all tests pass.

### A second rule: a model for live listening only (fixed 22 December 2026, before the pop test was run)

The candidate of `eval/reports/chord_finetune.md` was better live in all eight comparisons but not on opened files, so
live listening could use it while opened files keep v6. **That idea came after seeing those results**, so it has to pass
on songs neither model learned from: the RWC Popular Music recordings (CC BY-NC 4.0) whose charts were not in training or
tuning (`open-sets.mjs --rwc-pop`). They are never trained on, and the test is run once. It replaces v6 for live
listening only if, on those songs, live:

1. clean and through the cheap phone, the mean change is not below zero and its 95 % interval does not reach below −1 point;
2. through the other phone, the mean change is not below −1 point;
3. all tests pass, and `held-triads.mjs` finds no chord newly wrong live, other than very low pure tones, which both
   models mostly misread. (This exception too was made after seeing that list.)

Otherwise v6 stays for everything.

**Result: it failed** (22 December 2026): worse on real pop in every comparison, live −0.6 clean and −0.4 through the cheap
phone. v6 stays. See `eval/reports/chord_finetune.md`.

### The second round, with real pop in training (fixed 22 December 2026, before training it)

The first candidate never heard a real full band. This round adds the RWC-Pop recordings whose charts were in training or
tuning before; the 62 test songs stay out. One model is chosen on the tuning songs of the three real sets (GuitarSet,
Winterreise, RWC-Pop), live and file. It then meets the test songs once. **All test sets are then used for a second time**, so
a narrow pass means less than it would have the first time, and no further model is judged on them.

- It replaces v6 everywhere if rules 1 and 2 above hold with RWC-Pop as the pop set in place of the 27 lost songs, and
  `held-triads.mjs` finds no chord newly wrong other than very low pure tones.
- If that fails only for opened files, it is used for live listening alone.
- Otherwise v6 stays, and the work on it ends here.

**Result: v6 stays** (23 December 2026). The second candidate was better live on all three sets, by 0.3 to 0.7 points, but not on
opened files, and live it no longer reads a low C minor with overtones.

### Known weakness of v6 (2026-12-22)

`held-triads.mjs` shows that v6 reads a plain held E minor without room or noise as E major (E2 bass) or B augmented
(close position). The rules alone read it right, and so does v6 through the cheap phone.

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

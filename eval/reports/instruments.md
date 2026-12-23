# Instrument detector on OpenMIC-2018

Run: 2026-12-21, `eval/instrument_eval.mjs`, 234 clips of 10 s from `data/instrument_testset/`.

## Verdict

**The 3 weakest families are bass (F1 0.12), synth (0.33) and reed (0.53).**

- **Bass**: found in 1 of 13 clips, and 3 of its 4 checkable listings were wrong (two cellos and an accordion).
- **Synth**: found in 4 of 20 clips, with no confirmed false alarm. Usually nothing is listed instead.
- **Reed** (accordion only): found in 4 of 11 clips, with no confirmed false alarm.
- Bass and synth are clear. Third place is close: woodwind has F1 0.54, and when the clips are randomly redrawn, reed is in the bottom three 38% of the time and woodwind 32%.
- Overall the list is cautious: when it names a family other than bass it is rarely wrong, but it misses a lot. Guitar, piano, strings and mallets work well.
- **Percussion is not measured**: OpenMIC has no hand-percussion class, so 12 of our 13 families have a score.

## Per family

| Family | OpenMIC instruments | Clips with / without it | Right | False alarms | Missed | Precision | Recall | F1 |
|---|---|---|---|---|---|---|---|---|
| **bass** | bass | 13 / 22 | 1 | 3 | 12 | **25%** | **8%** | **0.12** |
| **synth** | synthesizer, organ | 20 / 10 | 4 | 0 | 16 | **100%** | **20%** | **0.33** |
| **reed** | accordion | 11 / 22 | 4 | 0 | 7 | **100%** | **36%** | **0.53** |
| woodwind | flute, clarinet, saxophone | 18 / 4 | 7 | 1 | 11 | 88% | 39% | 0.54 |
| plucked | banjo, mandolin, ukulele | 16 / 11 | 7 | 0 | 9 | 100% | 44% | 0.61 |
| voice | voice | 15 / 17 | 7 | 0 | 8 | 100% | 47% | 0.64 |
| brass | trumpet, trombone | 18 / 12 | 9 | 1 | 9 | 90% | 50% | 0.64 |
| drums | drums, cymbals | 33 / 10 | 19 | 0 | 14 | 100% | 58% | 0.73 |
| mallets | mallet percussion | 14 / 20 | 11 | 0 | 3 | 100% | 79% | 0.88 |
| strings | violin, cello | 20 / 10 | 17 | 1 | 3 | 94% | 85% | 0.89 |
| piano | piano | 12 / 19 | 10 | 0 | 2 | 100% | 83% | 0.91 |
| guitar | guitar | 20 / 18 | 17 | 0 | 3 | 100% | 85% | 0.92 |
| percussion | none | 0 / 0 | | | | not measured | not measured | |

Precision = right / (right + false alarms). Recall = right / (right + missed). F1 combines the two and sets the order.

## Why the weak ones are weak

ROC-AUC says how well the model's score separates clips with the family from clips without it, whatever the threshold (0.5 is guessing, 1 is perfect).

| Family | ROC-AUC | Reading |
|---|---|---|
| synth | 1.00 | The score separates the clips, but sits under the 0.15 entry level (median 0.023 on synthesizer clips, 0.068 on organ). A lower level for synth should help. |
| voice | 0.99 | Same pattern: median 0.071 against an entry level of 0.2. Singing is also intermittent: counting voice if it was listed at any moment raises recall from 47% to 73%, and precision becomes 92%. |
| reed | 0.84 | Partly the level (median 0.067), partly confusion with strings, brass and other families. |
| woodwind | 0.73 | Real confusion, mostly with brass and strings. Only 4 clips without woodwind, so this is rough. |
| bass | 0.71 | The model hardly hears bass inside a mix (median 0.019). Guitar was listed on 5 of the 12 misses. Lowering the level would mostly add false alarms. |

The ukulele and mandolin misses were mostly listed as guitar (7 of 9). The four-family limit of the list cost nothing here: scores are identical without it.

These thresholds should not be tuned on this set and then scored on it again. Draw new clips for the check.

## Method

- **Clips**: per family, 10 clips where OpenMIC listeners confirmed one of its instruments, and up to 10 where they ruled all of them out (only 4 exist for woodwind). Fixed random seed, no clip used twice, at most one clip per artist in each group, chosen without looking at model scores.
  Clips also count for any other family they have a label for, so the totals above are higher than 10.
- **Same code as the app**: last 6 s of audio, every 2 s, through the app's resampling, loudness levelling, AST model, `updateInstruments` and `shownInstruments`. A family is detected if it is listed when the clip ends.
- **Model version**: the 4-bit one the app uses on a graphics card (`q4f16`, WebGPU).

## Limits

- Small counts: one clip moves recall by 3 to 9 points, depending on the family.
- OpenMIC labels only a few instruments per clip. Listings nobody checked are left out of precision (61 in all, 21 of them guitar). Precision also depends on the mix of clips, so it is not what a listener would see on random songs.
- The audio is the CPJKU copy on Hugging Face (32 kHz MP3 of the same clips), because the original archive downloaded too slowly. Labels and track details are from the original archive.
- Clean recordings only. Not tested: a phone microphone, and the 8-bit model used on devices without a supported graphics card.

## Run it again

```bash
node eval/instrument_eval.mjs run --audio <folder with the WAV files>
node eval/instrument_eval.mjs report
```

Scores per clip are in `instruments_scores.json`. How to rebuild the clips: `data/instrument_testset/README.md`.

# D-FINE S thresholds for the AR camera

> **The AR camera has its own settings now:** `personThreshold` 0.14 and `instrumentThreshold` 0.2, in `src/ar/usePlayerDetector.js`. "Today's AR settings" and "Setting them in the AR view" below describe the version before that.

**Best pair: `personThreshold=0.25`, `instrumentThreshold=0.20`.** It gives the most performers fully right of all 81 pairs tried, and almost the most audience removed.

Scored on the 119 held-out frames (`labels.test.json`: 4 videos, 345 performers, 378 labelled audience members). Only the two score thresholds were changed.

| | OWL-ViT B/32 (0.20 / 0.10) | D-FINE S, today's AR settings (0.20 / 0.10) | **D-FINE S, best pair (0.25 / 0.20)** |
|---|---:|---:|---:|
| **Performer fully right** | 16.5% (57/345) | 22.0% (76/345) | **25.5% (88/345)** |
| **Audience removed** | 13.5% (51/378) | 33.1% (125/378) | **33.1% (125/378)** |
| Labelled audience shown as performers (lower is better) | 30 | 178 | 151 |
| Fully right, counting any guitar as a guitar ¹ | 27.2% (94/345) | 41.7% (144/345) | 44.6% (154/345) |
| Person precision | 72.1% | 44.4% | 52.3% |
| Person recall | 54.8% | 77.1% | 76.2% |

¹ Found, right position and right instrument family. Not a standard `eval:vision` metric; computed for this report from the same matches.

## Read this before setting them

- **D-FINE shows more audience as performers than OWL-ViT does: 151 against 30.** It finds far more people, so both "removed" and "shown" go up. "Audience removed" alone hides this. Score thresholds only partly fix it.
- **If effects spilling onto the crowd matters more, use 0.30 / 0.20.** Fully right 24.3% (84/345), audience removed 31.7% (120/378), and audience shown as performers falls from 151 to 118.
- **D-FINE cannot get a guitarist "fully right".** Its only guitar class is `Guitar`, while the labels say electric, acoustic or bass. That covers 89 of the 345 performers, so the headline score cannot pass about 74%.
- **Most of the gain over OWL-ViT is people with no listed instrument.** Correct "none" answers went from 1 to 36; the rest of the headline score is about level.

## How sure is this?

- **Instrument 0.20 instead of 0.10 is well supported.** It also wins on the 181 fine-tune frames (6 other videos, 921 performers): at person 0.25, fully right rises from 176 to 272.
- **Person 0.20 or 0.25 is close to a tie.** On the held-out frames it is 86 against 88. On the fine-tune frames 0.20 is ahead (306 against 272) and removes more audience (139 against 43 of 1,198), but it shows more of them as performers (91 against 72).
- **The exact score is optimistic**, because the pair was chosen on the frames it is scored on. When the pair is chosen on three videos and scored on the fourth, the total is 69, against 76 with today's settings. Four videos are too few to prove a small gain.
- **At the AR view's own frame size the pair still helps.** The AR view shrinks frames to 480 px. With the held-out frames shrunk the same way (JPEG quality 80; the app uses 70), 0.25 / 0.20 gets 81 right against 72 with today's settings, removes 105 audience members against 118, and shows 113 as performers against 151. The best headline score at that size is 84, at 0.20 / 0.20.

## Setting them in the AR view

`src/ar/usePlayerDetector.js` calls `runPipeline` without settings, so it uses the OWL-ViT defaults. Pass `resolveConfig({ personThreshold: 0.25, instrumentThreshold: 0.2 })` as the third argument there. Leave `DEFAULT_CONFIG` alone, because OWL-ViT still uses it.

## All settings

Tried in steps of 0.05; the tables show the main rows. Performers fully right, of 345:

| person ↓ / instrument → | 0.10 | 0.20 | 0.30 | 0.40 | 0.50 |
|---|---:|---:|---:|---:|---:|
| 0.20 | 76 | 86 | 84 | 82 | 75 |
| 0.25 | 77 | **88** | 87 | 81 | 74 |
| 0.30 | 74 | 84 | 83 | 77 | 71 |
| 0.40 | 68 | 78 | 77 | 71 | 65 |
| 0.50 | 61 | 70 | 69 | 66 | 60 |
| 0.60 | 54 | 57 | 55 | 53 | 47 |

Audience removed, of 378:

| person ↓ / instrument → | 0.10 | 0.20 | 0.30 | 0.40 | 0.50 |
|---|---:|---:|---:|---:|---:|
| 0.20 | 125 | 125 | 121 | 107 | 112 |
| 0.25 | 118 | **125** | 119 | 105 | 110 |
| 0.30 | 113 | 120 | 116 | 102 | 107 |
| 0.40 | 104 | 110 | 106 | 92 | 97 |
| 0.50 | 89 | 93 | 81 | 78 | 82 |
| 0.60 | 72 | 73 | 62 | 62 | 64 |

Labelled audience shown as performers (lower is better):

| person ↓ / instrument → | 0.10 | 0.20 | 0.30 | 0.40 | 0.50 |
|---|---:|---:|---:|---:|---:|
| 0.20 | 178 | 178 | 182 | 196 | 191 |
| 0.25 | 158 | **151** | 157 | 171 | 166 |
| 0.30 | 125 | 118 | 122 | 136 | 131 |
| 0.40 | 100 | 94 | 98 | 112 | 107 |
| 0.50 | 64 | 60 | 72 | 75 | 71 |
| 0.60 | 45 | 44 | 55 | 55 | 53 |

"Audience removed" falls as the person threshold rises because people who are never detected do not count as removed. They are not shown as performers either.

## Reproduce

The model output is on the shared drive: `vision_testset_images/raw_dfine_s_obj365.test.json`. OWL-ViT's numbers come from `eval/vision/2026-12-21-heldout/report.md`.

```bash
npm run eval:vision -- --labels data/vision_testset/labels.test.json --images <shared-drive>/vision_testset_images --model onnx-community/dfine_s_obj365-ONNX --raw-out raw_dfine_s_obj365.test.json
npm run eval:vision -- --labels data/vision_testset/labels.test.json --raw-in raw_dfine_s_obj365.test.json --set personThreshold=0.25 --set instrumentThreshold=0.2 --out eval/vision/2026-12-22-dfine
```

The second command overwrites this file with only the section below.

---

## Full evaluation at the best pair

- Mode: **model**
- Model: `onnx-community/dfine_s_obj365-ONNX`
- Date: 2026-12-22T01:45:19.021Z
- Images: 119
- Settings: personThreshold=0.25, instrumentThreshold=0.2, nmsIou=0.45, personExpand=0.15, minAssociation=0.3, audienceLine=0.5, belowStage=0.35, matchIou=0.5

### Summary

| Metric | Value |
|---|---:|
| **Performer fully right** (found + right instrument + right position) | **25.5%** (88/345) |
| Person precision | 52.3% |
| Person recall | 76.2% |
| Person F1 | 62.0% |
| Mean box IoU (matched) | 0.90 |
| Instrument right, for found performers | 33.5% (88/263) |
| Instrument family right (e.g. any guitar for a guitar) | 58.6% (154/263) |
| Position right | 98.9% (260/263) |
| Audience removed (labelled audience) | 33.1% (125/378) |
| Model speed | 205 ms/image mean, 253 ms p95 (4.9 images/s) |
| Performer count exact | 51.3% (mean error 1.98) |

### Which stage the errors come from

| Cause | Errors |
|---|---:|
| detector | 201 |
| audience | 159 |
| threshold | 73 |
| assignment | 52 |
| unknown | 10 |
| position | 3 |
| nms | 1 |
| matching | 1 |

### Instrument per performer (confusion)

| true ↓ / predicted → | Acoustic guitar | Bass guitar | Drum kit | Electric guitar | Flute | Guitar | Keyboard | Microphone | Saxophone | Trombone | Trumpet | Violin | none | (missed) |
|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|
| Acoustic guitar |  |  |  |  |  | 17 |  | 1 |  |  |  |  |  |  |
| Bass guitar |  |  | 2 |  |  | 17 | 1 | 2 |  |  |  |  |  | 5 |
| Drum kit |  |  | 10 |  |  |  |  |  |  |  |  |  |  | 9 |
| Electric guitar |  |  | 2 |  |  | 31 |  |  |  |  |  |  | 2 | 9 |
| Flute |  |  |  |  |  |  |  | 1 |  |  |  |  | 1 |  |
| Keyboard |  |  |  |  |  |  | 8 | 10 |  |  |  |  | 2 | 7 |
| Microphone |  |  | 23 |  |  | 7 | 1 | 17 |  |  |  |  | 5 | 5 |
| Saxophone |  |  |  |  |  | 1 |  | 1 | 8 |  |  |  | 3 | 1 |
| Trombone |  |  | 1 |  |  |  |  | 5 |  | 2 | 1 |  | 3 | 3 |
| Trumpet |  |  |  |  |  |  |  | 1 |  |  | 1 |  | 4 | 2 |
| Violin |  |  |  |  |  | 2 |  | 3 |  |  |  | 6 | 1 |  |
| none |  |  | 11 |  |  | 2 | 3 | 5 | 2 | 1 |  |  | 36 | 41 |

### Instrument detection (112 images with instrument boxes)

| Instrument | Precision | Recall | F1 | TP | FP | FN |
|---|---:|---:|---:|---:|---:|---:|
| Acoustic guitar | – | 0.0% | 0.0% | 0 | 0 | 32 |
| Bass guitar | – | 0.0% | 0.0% | 0 | 0 | 24 |
| Drum kit | 1.6% | 14.3% | 2.8% | 5 | 315 | 30 |
| Electric guitar | – | 0.0% | 0.0% | 0 | 0 | 51 |
| Flute | 100.0% | 50.0% | 66.7% | 1 | 0 | 1 |
| Guitar | 0.0% | – | 0.0% | 0 | 114 | 0 |
| Keyboard | 44.1% | 63.4% | 52.0% | 26 | 33 | 15 |
| Loudspeaker | 0.0% | – | 0.0% | 0 | 133 | 0 |
| Microphone | 5.9% | 43.8% | 10.4% | 21 | 334 | 27 |
| Saxophone | 80.0% | 61.5% | 69.6% | 8 | 2 | 5 |
| Trombone | 42.9% | 20.0% | 27.3% | 3 | 4 | 12 |
| Trumpet | 60.0% | 37.5% | 46.2% | 3 | 2 | 5 |
| Violin | 85.7% | 54.5% | 66.7% | 6 | 1 | 5 |
| **All** | 7.2% | 26.1% | 11.3% | 73 | 938 | 207 |

### Images with errors

- **dvids_699235/t0016.84s.jpg**: wrong-instrument [detector] expected Acoustic guitar got Guitar; missed-person [audience] expected none
- **dvids_699235/t0071.41s.jpg**: extra-instrument [assignment] expected none got Guitar; wrong-instrument [detector] expected Bass guitar got Guitar; wrong-instrument [detector] expected Acoustic guitar got Guitar; wrong-instrument [detector] expected Electric guitar got Guitar
- **dvids_699235/t0107.79s.jpg**: wrong-instrument [detector] expected Acoustic guitar got Guitar
- **dvids_699235/t0125.98s.jpg**: wrong-instrument [detector] expected Acoustic guitar got Guitar
- **dvids_699235/t0180.55s.jpg**: wrong-instrument [detector] expected Acoustic guitar got Guitar; missed-person [audience] expected Microphone
- **dvids_699235/t0198.74s.jpg**: wrong-instrument [detector] expected Bass guitar got Guitar
- **dvids_699235/t0216.93s.jpg**: wrong-instrument [detector] expected Acoustic guitar got Microphone; wrong-position [position] expected right got center
- **dvids_699235/t0253.31s.jpg**: extra-person [audience] got none; extra-person [audience] got none; extra-person [detector] got none; extra-person [audience] got none; extra-person [audience] got none; extra-person [audience] got none; extra-person [detector] got none; extra-person [audience] got none; extra-person [audience] got none; extra-person [audience] got none; extra-person [audience] got none; extra-person [audience] got none; extra-person [audience] got none; extra-person [audience] got none; extra-person [audience] got none
- **dvids_699235/t0326.07s.jpg**: wrong-instrument [detector] expected Bass guitar got Guitar
- **dvids_699235/t0344.26s.jpg**: wrong-instrument [detector] expected Acoustic guitar got Guitar
- **dvids_699235/t0453.41s.jpg**: wrong-instrument [detector] expected Bass guitar got Guitar; wrong-instrument [detector] expected Acoustic guitar got Guitar; wrong-instrument [detector] expected Acoustic guitar got Guitar
- **dvids_699235/t0489.79s.jpg**: wrong-instrument [detector] expected Bass guitar got Guitar; wrong-instrument [detector] expected Acoustic guitar got Guitar
- **dvids_699235/t0507.98s.jpg**: wrong-instrument [detector] expected Bass guitar got Guitar
- **dvids_941848/t0010.22s.jpg**: wrong-instrument [detector] expected Bass guitar got Guitar
- **dvids_941848/t0054.37s.jpg**: wrong-instrument [assignment] expected Keyboard got Microphone; wrong-instrument [detector] expected Electric guitar got Guitar
- **dvids_941848/t0098.53s.jpg**: wrong-instrument [detector] expected Electric guitar got Guitar; wrong-instrument [detector] expected Keyboard got none; wrong-instrument [detector] expected Bass guitar got Drum kit; wrong-instrument [detector] expected Microphone got none; missed-person [detector] expected Drum kit; extra-person [audience] got Guitar; extra-person [audience] got Keyboard; extra-person [audience] got Guitar; extra-person [audience] got Guitar
- **dvids_941848/t0120.61s.jpg**: wrong-instrument [threshold] expected Violin got none; wrong-instrument [detector] expected Microphone got Drum kit; wrong-instrument [detector] expected Electric guitar got none; wrong-instrument [detector] expected Keyboard got none; missed-person [threshold] expected Microphone; missed-person [threshold] expected Drum kit; missed-person [detector] expected Bass guitar; extra-person [detector] got none; extra-person [audience] got Drum kit; extra-person [audience] got Drum kit
- **dvids_941848/t0131.65s.jpg**: wrong-instrument [detector] expected Electric guitar got Drum kit; extra-instrument [assignment] expected none got Microphone; wrong-position [position] expected left got center; extra-person [detector] got Drum kit
- **dvids_941848/t0142.69s.jpg**: extra-instrument [assignment] expected none got Drum kit; missed-person [detector] expected Keyboard; missed-person [threshold] expected none; extra-person [detector] got Microphone
- **dvids_941848/t0153.73s.jpg**: wrong-instrument [assignment] expected Microphone got Keyboard; wrong-instrument [assignment] expected Microphone got Drum kit
- **dvids_941848/t0164.77s.jpg**: wrong-instrument [assignment] expected Microphone got Drum kit; wrong-instrument [assignment] expected Microphone got Drum kit; missed-person [threshold] expected Electric guitar
- **dvids_941848/t0175.81s.jpg**: extra-instrument [assignment] expected none got Keyboard; extra-instrument [assignment] expected none got Drum kit; extra-person [detector] got Microphone
- **dvids_941848/t0208.92s.jpg**: wrong-instrument [detector] expected Electric guitar got Guitar
- **dvids_941848/t0242.04s.jpg**: wrong-instrument [assignment] expected Keyboard got Microphone; wrong-instrument [threshold] expected Microphone got Drum kit
- **dvids_941848/t0330.36s.jpg**: extra-person [detector] got none; extra-person [detector] got none
- **dvids_969894/t0009.00s.jpg**: wrong-instrument [assignment] expected Microphone got Guitar; missed-person [threshold] expected Electric guitar; missed-person [detector] expected Drum kit; missed-person [threshold] expected Electric guitar; extra-person [detector] got Guitar; extra-person [audience] got Guitar
- **dvids_969894/t0027.00s.jpg**: wrong-instrument [detector] expected Electric guitar got Guitar; wrong-instrument [detector] expected Electric guitar got Guitar; extra-person [detector] got Drum kit
- **dvids_969894/t0030.00s.jpg**: wrong-instrument [detector] expected Microphone got none; wrong-instrument [detector] expected Electric guitar got Guitar; wrong-instrument [detector] expected Electric guitar got Guitar; extra-person [detector] got none
- **dvids_969894/t0075.00s.jpg**: wrong-instrument [detector] expected Microphone got Drum kit; wrong-instrument [detector] expected Electric guitar got Guitar; wrong-instrument [detector] expected Violin got Microphone; wrong-instrument [detector] expected Violin got Microphone; extra-person [audience] got Drum kit
- **dvids_969894/t0081.00s.jpg**: wrong-instrument [detector] expected Electric guitar got none; wrong-instrument [threshold] expected Microphone got Drum kit; wrong-instrument [detector] expected Violin got Microphone; wrong-instrument [detector] expected Violin got Guitar; extra-person [audience] got Drum kit
- **dvids_969894/t0045.00s.jpg**: extra-person [audience] got none; extra-person [audience] got none; extra-person [detector] got none; extra-person [audience] got none; extra-person [audience] got none; extra-person [audience] got none; extra-person [audience] got none; extra-person [audience] got none; extra-person [audience] got none; extra-person [audience] got none; extra-person [audience] got none; extra-person [audience] got none; extra-person [audience] got none; extra-person [audience] got none; extra-person [audience] got none; extra-person [audience] got none; extra-person [audience] got none; extra-person [audience] got none; extra-person [audience] got none; extra-person [audience] got none; extra-person [audience] got none; extra-person [audience] got none
- **dvids_940921/t0059.84s.jpg**: missed-person [audience] expected none; missed-person [audience] expected none; missed-person [audience] expected none; extra-person [detector] got none; extra-person [detector] got Microphone; extra-person [detector] got none
- **dvids_940921/t0110.33s.jpg**: missed-person [threshold] expected none; missed-person [threshold] expected none
- **dvids_940921/t0150.72s.jpg**: wrong-instrument [assignment] expected Trombone got Microphone; missed-person [threshold] expected none; missed-person [threshold] expected none; missed-person [threshold] expected none; missed-person [threshold] expected none; missed-person [threshold] expected none; missed-person [threshold] expected none; missed-person [threshold] expected none; missed-person [threshold] expected none; missed-person [threshold] expected none; missed-person [threshold] expected none; missed-person [threshold] expected none; missed-person [detector] expected none
- **dvids_940921/t0191.12s.jpg**: missed-person [threshold] expected none; extra-person [detector] got none; extra-person [detector] got none
- **dvids_940921/t0211.31s.jpg**: wrong-instrument [assignment] expected Flute got Microphone; missed-person [threshold] expected none
- **dvids_940921/t0241.61s.jpg**: wrong-instrument [detector] expected Electric guitar got Guitar; wrong-instrument [detector] expected Bass guitar got Guitar
- **dvids_940921/t0251.71s.jpg**: wrong-instrument [detector] expected Electric guitar got Guitar; wrong-instrument [detector] expected Bass guitar got Guitar
- **dvids_940921/t0282.00s.jpg**: wrong-instrument [detector] expected Trombone got none; wrong-instrument [detector] expected Electric guitar got Guitar
- **dvids_940921/t0292.10s.jpg**: wrong-instrument [detector] expected Electric guitar got Guitar; missed-person [threshold] expected Trombone; extra-person [detector] got none; extra-person [detector] got Trumpet
- **dvids_940921/t0009.35s.jpg**: extra-instrument [assignment] expected none got Microphone; wrong-instrument [threshold] expected Saxophone got Microphone; wrong-instrument [detector] expected Saxophone got none; wrong-instrument [detector] expected Flute got none; missed-person [threshold] expected Trumpet; missed-person [threshold] expected none; missed-person [threshold] expected none; missed-person [threshold] expected none; missed-person [detector] expected none; extra-person [detector] got none; extra-person [detector] got none; extra-person [detector] got none; extra-person [detector] got none
- **dvids_940921/t0034.27s.jpg**: extra-instrument [assignment] expected none got Drum kit
- **dvids_940921/t0046.72s.jpg**: extra-instrument [assignment] expected none got Drum kit; extra-person [detector] got Drum kit
- **dvids_940921/t0112.03s.jpg**: wrong-instrument [threshold] expected Trumpet got none; extra-person [detector] got none
- **dvids_940921/t0115.25s.jpg**: wrong-instrument [assignment] expected Trumpet got none; extra-person [detector] got Trumpet
- **dvids_940921/t0121.48s.jpg**: missed-person [nms] expected Trumpet; extra-person [detector] got Trumpet
- **dvids_940921/t0146.40s.jpg**: extra-instrument [assignment] expected none got Microphone; missed-person [threshold] expected Trombone; missed-person [threshold] expected none; missed-person [threshold] expected none; missed-person [threshold] expected none
- **dvids_940921/t0155.63s.jpg**: wrong-instrument [threshold] expected Trombone got Microphone; wrong-instrument [threshold] expected Trumpet got none; wrong-instrument [threshold] expected Trombone got none; extra-person [detector] got none; extra-person [detector] got none; extra-person [audience] got none; extra-person [detector] got none; extra-person [audience] got none; extra-person [audience] got none; extra-person [audience] got none; extra-person [audience] got none; extra-person [audience] got none; extra-person [detector] got none; extra-person [audience] got none; extra-person [detector] got none; extra-person [detector] got none; extra-person [audience] got none; extra-person [audience] got none; extra-person [audience] got none; extra-person [detector] got none
- **dvids_940921/t0158.86s.jpg**: wrong-instrument [detector] expected Trombone got none; extra-instrument [assignment] expected none got Microphone; extra-person [detector] got none; extra-person [detector] got none; extra-person [detector] got none; extra-person [detector] got none; extra-person [detector] got none; extra-person [detector] got none; extra-person [detector] got none
- **dvids_940921/t0171.32s.jpg**: extra-instrument [assignment] expected none got Saxophone; wrong-instrument [assignment] expected Trombone got Microphone; wrong-instrument [assignment] expected Saxophone got none; wrong-instrument [threshold] expected Trumpet got Microphone; missed-person [detector] expected Trombone; missed-person [audience] expected none; extra-person [detector] got Trombone
- **dvids_940921/t0177.55s.jpg**: wrong-instrument [assignment] expected Saxophone got none; wrong-instrument [assignment] expected Trombone got Microphone; extra-instrument [assignment] expected none got Saxophone; extra-instrument [assignment] expected none got Trombone; wrong-instrument [threshold] expected Trumpet got none; missed-person [audience] expected none; missed-person [threshold] expected none
- **dvids_940921/t0193.01s.jpg**: wrong-instrument [detector] expected Trombone got Microphone; missed-person [threshold] expected Saxophone; extra-person [detector] got Trombone; extra-person [detector] got none; extra-person [detector] got none
- **dvids_940921/t0202.47s.jpg**: missed-person [threshold] expected none
- **dvids_940921/t0208.70s.jpg**: missed-person [threshold] expected Drum kit; extra-person [detector] got Drum kit
- **dvids_940921/t0214.93s.jpg**: extra-instrument [assignment] expected none got Keyboard; missed-person [threshold] expected none; missed-person [matching] expected none; extra-person [detector] got none; extra-person [detector] got none
- **dvids_940921/t0233.62s.jpg**: wrong-instrument [detector] expected Electric guitar got Guitar
- **dvids_940921/t0242.85s.jpg**: wrong-instrument [detector] expected Electric guitar got Guitar; wrong-instrument [detector] expected Electric guitar got Guitar
- **dvids_940921/t0264.77s.jpg**: wrong-instrument [unknown] expected Microphone got none
- **dvids_940921/t0271.00s.jpg**: wrong-instrument [unknown] expected Microphone got Drum kit; missed-person [threshold] expected Microphone; extra-person [detector] got none; extra-person [detector] got Drum kit
- **dvids_940921/t0277.23s.jpg**: wrong-instrument [detector] expected Electric guitar got Guitar; wrong-instrument [threshold] expected Trombone got Drum kit
- **dvids_940921/t0302.15s.jpg**: wrong-instrument [threshold] expected Trombone got Trumpet; extra-instrument [assignment] expected none got Drum kit; missed-person [threshold] expected Electric guitar; extra-person [detector] got Microphone
- **dvids_941848/t0012.54s.jpg**: wrong-instrument [detector] expected Bass guitar got Guitar
- **dvids_941848/t0014.99s.jpg**: wrong-instrument [detector] expected Bass guitar got Guitar
- **dvids_941848/t0020.44s.jpg**: wrong-instrument [detector] expected Bass guitar got Guitar
- **dvids_941848/t0025.89s.jpg**: wrong-instrument [detector] expected Bass guitar got Guitar
- **dvids_941848/t0047.68s.jpg**: wrong-instrument [threshold] expected Microphone got none; wrong-instrument [threshold] expected Keyboard got Microphone; missed-person [threshold] expected Electric guitar; extra-person [detector] got Guitar
- **dvids_941848/t0056.13s.jpg**: wrong-instrument [threshold] expected Keyboard got Microphone; wrong-instrument [detector] expected Electric guitar got Guitar; wrong-instrument [threshold] expected Microphone got Guitar
- **dvids_941848/t0058.58s.jpg**: wrong-instrument [assignment] expected Microphone got Guitar; wrong-instrument [assignment] expected Keyboard got Microphone; wrong-instrument [detector] expected Electric guitar got Guitar
- **dvids_941848/t0085.83s.jpg**: wrong-instrument [detector] expected Electric guitar got Guitar
- **dvids_941848/t0099.73s.jpg**: wrong-instrument [detector] expected Microphone got Drum kit; missed-person [detector] expected Electric guitar; missed-person [threshold] expected Keyboard; missed-person [threshold] expected Drum kit; missed-person [threshold] expected Bass guitar; missed-person [detector] expected Microphone; extra-person [audience] got Drum kit; extra-person [detector] got Guitar; extra-person [audience] got Drum kit; extra-person [audience] got none
- **dvids_941848/t0102.18s.jpg**: wrong-instrument [threshold] expected Microphone got none; missed-person [detector] expected Keyboard; missed-person [detector] expected none; extra-person [audience] got none; extra-person [audience] got none; extra-person [audience] got Keyboard; extra-person [detector] got none; extra-person [detector] got none; extra-person [audience] got none
- **dvids_941848/t0107.63s.jpg**: wrong-instrument [detector] expected Electric guitar got Guitar; wrong-instrument [unknown] expected Violin got Guitar; wrong-instrument [unknown] expected Microphone got Guitar; missed-person [detector] expected Keyboard; missed-person [threshold] expected Bass guitar; extra-person [audience] got Keyboard; extra-person [detector] got none; extra-person [audience] got none
- **dvids_941848/t0113.08s.jpg**: wrong-instrument [detector] expected Microphone got Guitar; wrong-instrument [detector] expected Electric guitar got Guitar; missed-person [threshold] expected Microphone; extra-person [audience] got Guitar; extra-person [audience] got Keyboard; extra-person [audience] got Drum kit; extra-person [detector] got none; extra-person [audience] got Drum kit; extra-person [detector] got Drum kit; extra-person [audience] got Drum kit; extra-person [detector] got none; extra-person [audience] got none
- **dvids_941848/t0121.53s.jpg**: wrong-instrument [assignment] expected Microphone got Drum kit
- **dvids_941848/t0123.98s.jpg**: wrong-instrument [assignment] expected Microphone got Drum kit; wrong-instrument [assignment] expected Microphone got Drum kit; extra-person [detector] got Drum kit
- **dvids_941848/t0132.43s.jpg**: wrong-instrument [unknown] expected Microphone got Drum kit; wrong-instrument [detector] expected Bass guitar got Keyboard; wrong-position [position] expected left got center
- **dvids_941848/t0134.88s.jpg**: extra-instrument [assignment] expected none got Drum kit
- **dvids_941848/t0143.33s.jpg**: wrong-instrument [unknown] expected Microphone got Drum kit; missed-person [detector] expected Keyboard; extra-person [detector] got Keyboard
- **dvids_941848/t0145.78s.jpg**: wrong-instrument [detector] expected Bass guitar got Guitar; wrong-instrument [detector] expected Microphone got Drum kit; missed-person [detector] expected Keyboard; missed-person [threshold] expected Drum kit; extra-person [detector] got Microphone; extra-person [detector] got Guitar; extra-person [detector] got Drum kit
- **dvids_941848/t0151.23s.jpg**: wrong-instrument [assignment] expected Microphone got Drum kit; missed-person [threshold] expected none
- **dvids_941848/t0162.13s.jpg**: wrong-instrument [assignment] expected Keyboard got Microphone; wrong-instrument [assignment] expected Microphone got Drum kit; missed-person [threshold] expected none
- **dvids_941848/t0167.58s.jpg**: wrong-instrument [threshold] expected Microphone got Drum kit; wrong-instrument [assignment] expected Microphone got Drum kit; wrong-instrument [detector] expected Bass guitar got Drum kit; missed-person [detector] expected Drum kit
- **dvids_941848/t0173.02s.jpg**: wrong-instrument [assignment] expected Microphone got Drum kit; wrong-instrument [detector] expected Microphone got Drum kit; missed-person [threshold] expected Bass guitar; extra-person [detector] got Keyboard
- **dvids_941848/t0178.47s.jpg**: extra-instrument [assignment] expected none got Drum kit; extra-instrument [assignment] expected none got Drum kit; wrong-instrument [detector] expected Electric guitar got Guitar; missed-person [detector] expected Electric guitar; extra-person [detector] got none; extra-person [detector] got Microphone
- **dvids_941848/t0183.92s.jpg**: extra-instrument [assignment] expected none got Keyboard; extra-instrument [assignment] expected none got Drum kit; wrong-instrument [detector] expected Electric guitar got Guitar
- **dvids_941848/t0194.82s.jpg**: extra-instrument [assignment] expected none got Guitar; extra-instrument [assignment] expected none got Drum kit; missed-person [threshold] expected Drum kit; missed-person [audience] expected Electric guitar; extra-person [detector] got Drum kit
- **dvids_941848/t0200.27s.jpg**: extra-instrument [assignment] expected none got Drum kit; wrong-instrument [detector] expected Electric guitar got Guitar; missed-person [threshold] expected Drum kit; extra-person [detector] got Drum kit
- **dvids_941848/t0205.72s.jpg**: wrong-instrument [detector] expected Electric guitar got Guitar
- **dvids_941848/t0222.07s.jpg**: wrong-instrument [assignment] expected Keyboard got Microphone
- **dvids_941848/t0232.97s.jpg**: wrong-instrument [threshold] expected Microphone got Drum kit; missed-person [threshold] expected none
- **dvids_941848/t0238.42s.jpg**: wrong-instrument [assignment] expected Keyboard got Microphone; wrong-instrument [assignment] expected Microphone got Drum kit; missed-person [threshold] expected Bass guitar; missed-person [detector] expected none
- **dvids_941848/t0249.32s.jpg**: missed-person [threshold] expected Keyboard; missed-person [threshold] expected none; extra-person [detector] got Microphone
- **dvids_941848/t0265.67s.jpg**: wrong-instrument [assignment] expected Keyboard got Microphone
- **dvids_941848/t0271.12s.jpg**: wrong-instrument [threshold] expected Keyboard got Microphone
- **dvids_941848/t0334.06s.jpg**: extra-person [detector] got none
- **dvids_699235/t0044.90s.jpg**: extra-instrument [assignment] expected none got Microphone; wrong-instrument [detector] expected Acoustic guitar got Guitar; wrong-instrument [detector] expected Acoustic guitar got Guitar; wrong-instrument [detector] expected Bass guitar got Guitar
- **dvids_699235/t0067.34s.jpg**: wrong-instrument [detector] expected Acoustic guitar got Guitar; wrong-instrument [detector] expected Electric guitar got Guitar; wrong-instrument [detector] expected Bass guitar got Guitar; missed-person [audience] expected none
- **dvids_699235/t0112.24s.jpg**: wrong-instrument [detector] expected Bass guitar got Guitar
- **dvids_699235/t0134.69s.jpg**: wrong-instrument [detector] expected Acoustic guitar got Guitar
- **dvids_699235/t0224.48s.jpg**: wrong-instrument [detector] expected Acoustic guitar got Guitar
- **dvids_699235/t0448.96s.jpg**: wrong-instrument [detector] expected Acoustic guitar got Guitar
- **dvids_969894/t0011.33s.jpg**: wrong-instrument [detector] expected Electric guitar got Guitar; wrong-instrument [detector] expected Electric guitar got Drum kit; extra-person [audience] got Guitar
- **dvids_969894/t0024.32s.jpg**: wrong-instrument [detector] expected Electric guitar got Guitar; extra-person [detector] got Guitar
- **dvids_969894/t0029.99s.jpg**: wrong-instrument [detector] expected Electric guitar got Guitar; missed-person [detector] expected Electric guitar; extra-person [detector] got none; extra-person [detector] got Guitar
- **dvids_969894/t0045.98s.jpg**: extra-person [audience] got none; extra-person [detector] got none; extra-person [audience] got none; extra-person [audience] got none; extra-person [audience] got none; extra-person [audience] got none; extra-person [audience] got none; extra-person [audience] got none; extra-person [audience] got none; extra-person [audience] got none; extra-person [audience] got none; extra-person [audience] got none; extra-person [audience] got none; extra-person [detector] got none; extra-person [audience] got none; extra-person [detector] got none; extra-person [audience] got none; extra-person [audience] got none; extra-person [audience] got none; extra-person [audience] got none; extra-person [detector] got none
- **dvids_969894/t0050.98s.jpg**: extra-person [audience] got none; extra-person [audience] got none; extra-person [audience] got none; extra-person [audience] got none; extra-person [audience] got none; extra-person [audience] got none; extra-person [audience] got none; extra-person [audience] got none; extra-person [audience] got none; extra-person [detector] got none; extra-person [audience] got none; extra-person [audience] got none; extra-person [audience] got none; extra-person [audience] got none; extra-person [audience] got none; extra-person [audience] got none; extra-person [audience] got none; extra-person [audience] got none; extra-person [audience] got none; extra-person [audience] got none; extra-person [audience] got none
- **dvids_969894/t0058.98s.jpg**: extra-person [detector] got none; extra-person [detector] got none; extra-person [audience] got none; extra-person [audience] got none; extra-person [detector] got none; extra-person [audience] got none; extra-person [audience] got none; extra-person [audience] got none; extra-person [detector] got none; extra-person [audience] got none; extra-person [audience] got none; extra-person [audience] got none; extra-person [detector] got none; extra-person [audience] got none; extra-person [audience] got none; extra-person [audience] got none; extra-person [detector] got none
- **dvids_969894/t0064.31s.jpg**: extra-person [audience] got none; extra-person [audience] got none; extra-person [audience] got none; extra-person [detector] got none; extra-person [detector] got none; extra-person [audience] got none; extra-person [audience] got none; extra-person [audience] got none; extra-person [audience] got none; extra-person [audience] got none; extra-person [audience] got none; extra-person [audience] got none; extra-person [audience] got none; extra-person [audience] got none
- **dvids_969894/t0069.64s.jpg**: extra-person [audience] got none; extra-person [audience] got none; extra-person [audience] got none; extra-person [detector] got none; extra-person [audience] got none; extra-person [audience] got none; extra-person [audience] got none; extra-person [detector] got none; extra-person [audience] got none; extra-person [audience] got none; extra-person [audience] got none; extra-person [audience] got none; extra-person [audience] got none; extra-person [audience] got none; extra-person [audience] got none; extra-person [audience] got none; extra-person [audience] got none; extra-person [audience] got none; extra-person [audience] got none; extra-person [audience] got none; extra-person [audience] got none; extra-person [audience] got none
- **dvids_969894/t0077.97s.jpg**: wrong-instrument [detector] expected Acoustic guitar got Guitar; wrong-instrument [unknown] expected Bass guitar got Microphone; wrong-instrument [detector] expected Electric guitar got Guitar; wrong-instrument [unknown] expected Microphone got Guitar; extra-person [audience] got Drum kit
- **dvids_969894/t0077.64s.jpg**: wrong-instrument [detector] expected Saxophone got Guitar; wrong-instrument [unknown] expected Microphone got Guitar; wrong-instrument [detector] expected Acoustic guitar got Guitar; wrong-instrument [unknown] expected Bass guitar got Microphone; extra-person [detector] got Drum kit

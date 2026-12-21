# Vision evaluation

- Mode: **oracle** (ground-truth boxes: tests assignment and position only)
- Date: 2026-12-21T01:14:13.635Z
- Images: 119
- Settings: personThreshold=0.2, instrumentThreshold=0.1, nmsIou=0.45, personExpand=0.15, minAssociation=0.3, audienceLine=0.5, belowStage=0.35, matchIou=0.5

## Summary

| Metric | Value |
|---|---:|
| **Performer fully right** (found + right instrument + right position) | **77.4%** (267/345) |
| Person precision | 60.2% |
| Person recall | 93.0% |
| Person F1 | 73.1% |
| Mean box IoU (matched) | 1.00 |
| Instrument right, for found performers | 83.2% (267/321) |
| Instrument family right (e.g. any guitar for a guitar) | 83.2% (267/321) |
| Position right | 100.0% (321/321) |
| Audience removed (labelled audience) | 40.5% (153/378) |
| Performer count exact | 69.7% (mean error 1.92) |

## Which stage the errors come from

| Cause | Errors |
|---|---:|
| audience | 235 |
| assignment | 44 |
| unknown | 10 |
| matching | 1 |

## Instrument per performer (confusion)

| true ↓ / predicted → | Acoustic guitar | Bass guitar | Drum kit | Electric guitar | Flute | Keyboard | Microphone | Saxophone | Trombone | Trumpet | Violin | none | (missed) |
|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|
| Acoustic guitar | 18 |  |  |  |  |  |  |  |  |  |  |  |  |
| Bass guitar |  | 21 |  |  |  |  |  |  |  |  |  | 4 | 2 |
| Drum kit |  |  | 9 |  |  |  |  |  |  |  |  | 6 | 4 |
| Electric guitar |  |  |  | 42 |  |  |  |  |  |  |  |  | 2 |
| Flute |  |  |  |  | 1 |  |  |  |  |  |  | 1 |  |
| Keyboard |  | 1 |  |  |  | 24 |  |  |  |  |  | 2 |  |
| Microphone | 1 |  | 5 | 3 |  | 1 | 40 |  |  |  |  | 6 | 2 |
| Saxophone |  |  |  |  |  |  |  | 12 |  |  |  | 2 |  |
| Trombone |  |  |  |  |  |  |  | 1 | 11 |  |  | 3 |  |
| Trumpet |  |  |  |  |  |  |  |  |  | 7 |  | 1 |  |
| Violin |  |  |  |  |  |  |  |  |  |  | 11 | 1 |  |
| none |  |  | 7 | 1 | 1 | 3 |  | 1 | 3 |  |  | 71 | 14 |

## Instrument detection (112 images with instrument boxes)

| Instrument | Precision | Recall | F1 | TP | FP | FN |
|---|---:|---:|---:|---:|---:|---:|
| Acoustic guitar | 100.0% | 100.0% | 100.0% | 32 | 0 | 0 |
| Bass guitar | 100.0% | 100.0% | 100.0% | 24 | 0 | 0 |
| Drum kit | 100.0% | 100.0% | 100.0% | 35 | 0 | 0 |
| Electric guitar | 100.0% | 100.0% | 100.0% | 51 | 0 | 0 |
| Flute | 100.0% | 100.0% | 100.0% | 2 | 0 | 0 |
| Keyboard | 100.0% | 100.0% | 100.0% | 41 | 0 | 0 |
| Microphone | 100.0% | 100.0% | 100.0% | 48 | 0 | 0 |
| Saxophone | 100.0% | 100.0% | 100.0% | 13 | 0 | 0 |
| Trombone | 100.0% | 100.0% | 100.0% | 15 | 0 | 0 |
| Trumpet | 100.0% | 100.0% | 100.0% | 8 | 0 | 0 |
| Violin | 100.0% | 100.0% | 100.0% | 11 | 0 | 0 |
| **All** | 100.0% | 100.0% | 100.0% | 280 | 0 | 0 |

## Images with errors

- **dvids_699235/t0016.84s.jpg**: missed-person [audience] expected none
- **dvids_699235/t0071.41s.jpg**: missed-person [audience] expected none
- **dvids_699235/t0180.55s.jpg**: missed-person [audience] expected Microphone
- **dvids_699235/t0253.31s.jpg**: extra-person [audience] got none; extra-person [audience] got none; extra-person [audience] got none; extra-person [audience] got none; extra-person [audience] got none; extra-person [audience] got none; extra-person [audience] got none; extra-person [audience] got none; extra-person [audience] got none; extra-person [audience] got none; extra-person [audience] got none; extra-person [audience] got none; extra-person [audience] got none; extra-person [audience] got none; extra-person [audience] got none; extra-person [audience] got none; extra-person [audience] got none; extra-person [audience] got none; extra-person [audience] got none; extra-person [audience] got none; extra-person [audience] got none; extra-person [audience] got none; extra-person [audience] got none; extra-person [audience] got none; extra-person [audience] got none; extra-person [audience] got none
- **dvids_941848/t0098.53s.jpg**: wrong-instrument [assignment] expected Bass guitar got none; extra-person [audience] got Acoustic guitar; extra-person [audience] got none; extra-person [audience] got Bass guitar
- **dvids_941848/t0120.61s.jpg**: wrong-instrument [assignment] expected Keyboard got none; wrong-instrument [assignment] expected Drum kit got none; extra-person [audience] got Keyboard; extra-person [audience] got Keyboard; extra-person [audience] got Drum kit
- **dvids_941848/t0131.65s.jpg**: wrong-instrument [assignment] expected Drum kit got none
- **dvids_941848/t0142.69s.jpg**: extra-instrument [assignment] expected none got Drum kit; missed-person [audience] expected none
- **dvids_941848/t0153.73s.jpg**: wrong-instrument [assignment] expected Microphone got Keyboard
- **dvids_941848/t0175.81s.jpg**: extra-instrument [assignment] expected none got Keyboard; extra-instrument [assignment] expected none got Drum kit
- **dvids_941848/t0242.04s.jpg**: wrong-instrument [assignment] expected Microphone got Drum kit
- **dvids_969894/t0009.00s.jpg**: wrong-instrument [assignment] expected Microphone got Electric guitar; extra-person [audience] got Acoustic guitar
- **dvids_969894/t0081.00s.jpg**: extra-person [audience] got Acoustic guitar
- **dvids_969894/t0045.00s.jpg**: extra-person [audience] got none; extra-person [audience] got none; extra-person [audience] got none; extra-person [audience] got none; extra-person [audience] got none; extra-person [audience] got none; extra-person [audience] got none; extra-person [audience] got none; extra-person [audience] got none; extra-person [audience] got none; extra-person [audience] got none; extra-person [audience] got none; extra-person [audience] got none; extra-person [audience] got none; extra-person [audience] got none; extra-person [audience] got none; extra-person [audience] got none; extra-person [audience] got none; extra-person [audience] got none; extra-person [audience] got none; extra-person [audience] got none; extra-person [audience] got none; extra-person [audience] got none; extra-person [audience] got none; extra-person [audience] got none; extra-person [audience] got none; extra-person [audience] got none; extra-person [audience] got none; extra-person [audience] got none
- **dvids_940921/t0059.84s.jpg**: missed-person [audience] expected none; missed-person [audience] expected none; missed-person [audience] expected none
- **dvids_940921/t0150.72s.jpg**: wrong-instrument [assignment] expected Trombone got none; extra-instrument [assignment] expected none got Trombone; missed-person [audience] expected none
- **dvids_940921/t0211.31s.jpg**: missed-person [audience] expected none
- **dvids_940921/t0009.35s.jpg**: extra-instrument [assignment] expected none got Flute; wrong-instrument [assignment] expected Flute got none; missed-person [audience] expected none
- **dvids_940921/t0034.27s.jpg**: extra-instrument [assignment] expected none got Keyboard
- **dvids_940921/t0121.48s.jpg**: wrong-instrument [assignment] expected Trumpet got none
- **dvids_940921/t0146.40s.jpg**: wrong-instrument [assignment] expected Trombone got none; wrong-instrument [assignment] expected Trombone got none; extra-instrument [assignment] expected none got Trombone; extra-instrument [assignment] expected none got Trombone
- **dvids_940921/t0155.63s.jpg**: extra-person [audience] got none; extra-person [audience] got none; extra-person [audience] got none; extra-person [audience] got none; extra-person [audience] got none; extra-person [audience] got none; extra-person [audience] got none; extra-person [audience] got none; extra-person [audience] got none; extra-person [audience] got none; extra-person [audience] got none; extra-person [audience] got none; extra-person [audience] got none; extra-person [audience] got none; extra-person [audience] got none; extra-person [audience] got none; extra-person [audience] got none; extra-person [audience] got none; extra-person [audience] got none; extra-person [audience] got none; extra-person [audience] got none
- **dvids_940921/t0171.32s.jpg**: wrong-instrument [assignment] expected Saxophone got none; extra-instrument [assignment] expected none got Saxophone; missed-person [audience] expected none
- **dvids_940921/t0177.55s.jpg**: missed-person [audience] expected none
- **dvids_940921/t0193.01s.jpg**: wrong-instrument [assignment] expected Saxophone got none; wrong-instrument [assignment] expected Trombone got Saxophone
- **dvids_940921/t0208.70s.jpg**: wrong-instrument [assignment] expected Drum kit got none
- **dvids_940921/t0214.93s.jpg**: missed-person [matching] expected none; extra-person [audience] got none; extra-person [audience] got none; extra-person [audience] got none; extra-person [audience] got none; extra-person [audience] got none; extra-person [audience] got none; extra-person [audience] got none; extra-person [audience] got none; extra-person [audience] got none
- **dvids_940921/t0233.62s.jpg**: wrong-instrument [assignment] expected Microphone got Electric guitar; missed-person [audience] expected Electric guitar
- **dvids_940921/t0264.77s.jpg**: wrong-instrument [unknown] expected Microphone got none
- **dvids_940921/t0271.00s.jpg**: wrong-instrument [unknown] expected Microphone got Drum kit
- **dvids_940921/t0302.15s.jpg**: missed-person [audience] expected none
- **dvids_941848/t0056.13s.jpg**: wrong-instrument [assignment] expected Microphone got Acoustic guitar
- **dvids_941848/t0058.58s.jpg**: wrong-instrument [assignment] expected Microphone got Electric guitar
- **dvids_941848/t0099.73s.jpg**: missed-person [audience] expected Drum kit; missed-person [audience] expected Bass guitar; missed-person [audience] expected Microphone; extra-person [audience] got Acoustic guitar; extra-person [audience] got Drum kit; extra-person [audience] got Bass guitar
- **dvids_941848/t0102.18s.jpg**: extra-person [audience] got Electric guitar; extra-person [audience] got none
- **dvids_941848/t0107.63s.jpg**: wrong-instrument [assignment] expected Bass guitar got none; wrong-instrument [unknown] expected Microphone got none; wrong-instrument [unknown] expected Violin got none; extra-person [audience] got Bass guitar; extra-person [audience] got none
- **dvids_941848/t0113.08s.jpg**: wrong-instrument [assignment] expected Microphone got none; extra-person [audience] got Keyboard
- **dvids_941848/t0132.43s.jpg**: wrong-instrument [assignment] expected Drum kit got none; wrong-instrument [unknown] expected Microphone got none
- **dvids_941848/t0134.88s.jpg**: extra-instrument [assignment] expected none got Drum kit
- **dvids_941848/t0143.33s.jpg**: wrong-instrument [unknown] expected Microphone got Drum kit; missed-person [audience] expected Drum kit
- **dvids_941848/t0145.78s.jpg**: wrong-instrument [assignment] expected Microphone got Drum kit; missed-person [audience] expected Drum kit
- **dvids_941848/t0162.13s.jpg**: wrong-instrument [assignment] expected Microphone got Drum kit
- **dvids_941848/t0178.47s.jpg**: extra-instrument [assignment] expected none got Drum kit
- **dvids_941848/t0183.92s.jpg**: extra-instrument [assignment] expected none got Keyboard; extra-instrument [assignment] expected none got Drum kit
- **dvids_941848/t0194.82s.jpg**: extra-instrument [assignment] expected none got Electric guitar; extra-instrument [assignment] expected none got Drum kit; missed-person [audience] expected Drum kit; missed-person [audience] expected Electric guitar
- **dvids_941848/t0200.27s.jpg**: extra-instrument [assignment] expected none got Drum kit; wrong-instrument [assignment] expected Drum kit got none
- **dvids_941848/t0238.42s.jpg**: wrong-instrument [assignment] expected Keyboard got Bass guitar; missed-person [audience] expected Bass guitar
- **dvids_941848/t0271.12s.jpg**: wrong-instrument [assignment] expected Keyboard got none
- **dvids_699235/t0067.34s.jpg**: missed-person [audience] expected none
- **dvids_969894/t0011.33s.jpg**: extra-person [audience] got Acoustic guitar
- **dvids_969894/t0024.32s.jpg**: extra-person [audience] got none
- **dvids_969894/t0045.98s.jpg**: extra-person [audience] got none; extra-person [audience] got none; extra-person [audience] got none; extra-person [audience] got none; extra-person [audience] got none; extra-person [audience] got none; extra-person [audience] got none; extra-person [audience] got none; extra-person [audience] got none; extra-person [audience] got none; extra-person [audience] got none; extra-person [audience] got none; extra-person [audience] got none; extra-person [audience] got none; extra-person [audience] got none; extra-person [audience] got none; extra-person [audience] got none; extra-person [audience] got none; extra-person [audience] got none; extra-person [audience] got none; extra-person [audience] got none; extra-person [audience] got none; extra-person [audience] got none
- **dvids_969894/t0050.98s.jpg**: extra-person [audience] got none; extra-person [audience] got none; extra-person [audience] got none; extra-person [audience] got none; extra-person [audience] got none; extra-person [audience] got none; extra-person [audience] got none; extra-person [audience] got none; extra-person [audience] got none; extra-person [audience] got none; extra-person [audience] got none; extra-person [audience] got none; extra-person [audience] got none; extra-person [audience] got none; extra-person [audience] got none; extra-person [audience] got none; extra-person [audience] got none; extra-person [audience] got none; extra-person [audience] got none; extra-person [audience] got none; extra-person [audience] got none; extra-person [audience] got none; extra-person [audience] got none
- **dvids_969894/t0058.98s.jpg**: extra-person [audience] got none; extra-person [audience] got none; extra-person [audience] got none; extra-person [audience] got none; extra-person [audience] got none; extra-person [audience] got none; extra-person [audience] got none; extra-person [audience] got none; extra-person [audience] got none; extra-person [audience] got none; extra-person [audience] got none; extra-person [audience] got none; extra-person [audience] got none; extra-person [audience] got none; extra-person [audience] got none; extra-person [audience] got none; extra-person [audience] got none
- **dvids_969894/t0064.31s.jpg**: extra-person [audience] got none; extra-person [audience] got none; extra-person [audience] got none; extra-person [audience] got none; extra-person [audience] got none; extra-person [audience] got none; extra-person [audience] got none; extra-person [audience] got none; extra-person [audience] got none; extra-person [audience] got none; extra-person [audience] got none; extra-person [audience] got none; extra-person [audience] got none; extra-person [audience] got none; extra-person [audience] got none; extra-person [audience] got none; extra-person [audience] got none; extra-person [audience] got none; extra-person [audience] got none; extra-person [audience] got none
- **dvids_969894/t0069.64s.jpg**: extra-person [audience] got none; extra-person [audience] got none; extra-person [audience] got none; extra-person [audience] got none; extra-person [audience] got none; extra-person [audience] got none; extra-person [audience] got none; extra-person [audience] got none; extra-person [audience] got none; extra-person [audience] got none; extra-person [audience] got none; extra-person [audience] got none; extra-person [audience] got none; extra-person [audience] got none; extra-person [audience] got none; extra-person [audience] got none; extra-person [audience] got none; extra-person [audience] got none; extra-person [audience] got none; extra-person [audience] got none; extra-person [audience] got none; extra-person [audience] got none; extra-person [audience] got none; extra-person [audience] got none; extra-person [audience] got none
- **dvids_969894/t0077.97s.jpg**: wrong-instrument [unknown] expected Microphone got none; wrong-instrument [unknown] expected Bass guitar got none
- **dvids_969894/t0077.64s.jpg**: wrong-instrument [unknown] expected Microphone got none; wrong-instrument [assignment] expected Drum kit got none; wrong-instrument [unknown] expected Bass guitar got none; extra-person [audience] got Drum kit

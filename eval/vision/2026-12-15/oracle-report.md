# Vision evaluation

- Mode: **oracle** (ground-truth boxes: tests assignment and position only)
- Date: 2026-12-15T02:45:04.879Z
- Images: 100
- Settings: personThreshold=0.2, instrumentThreshold=0.1, nmsIou=0.45, personExpand=0.15, minAssociation=0.3, audienceLine=0.5, belowStage=0.35, matchIou=0.5

## Summary

| Metric | Value |
|---|---:|
| **Performer fully right** (found + right instrument + right position) | **83.1%** (290/349) |
| Person precision | 81.1% |
| Person recall | 89.7% |
| Person F1 | 85.2% |
| Mean box IoU (matched) | 1.00 |
| Instrument right, for found performers | 92.7% (290/313) |
| Instrument family right (e.g. any guitar for a guitar) | 92.7% (290/313) |
| Position right | 100.0% (313/313) |
| Audience removed (labelled audience) | 73.0% (271/371) |
| Performer count exact | 71.0% (mean error 1.07) |

## Which stage the errors come from

| Cause | Errors |
|---|---:|
| audience | 109 |
| assignment | 21 |
| unknown | 2 |

## Instrument per performer (confusion)

| true ↓ / predicted → | Acoustic guitar | Bass guitar | Drum kit | Electric guitar | Flute | Keyboard | Microphone | Saxophone | Trombone | Trumpet | Violin | none | (missed) |
|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|
| Acoustic guitar | 22 |  |  |  |  |  |  |  |  |  |  |  |  |
| Bass guitar |  | 13 |  |  |  |  |  |  |  |  |  | 2 |  |
| Drum kit |  |  | 10 |  |  |  |  |  |  |  |  | 2 |  |
| Electric guitar |  |  |  | 39 |  |  |  |  |  |  |  |  |  |
| Flute |  |  |  |  | 3 |  |  |  |  |  |  |  |  |
| Keyboard |  |  |  |  |  | 14 |  |  |  |  |  | 5 | 1 |
| Microphone |  | 1 | 1 | 1 |  | 1 | 46 |  |  |  |  | 2 | 2 |
| Saxophone |  |  |  |  |  |  |  | 9 |  |  |  | 1 |  |
| Trombone |  |  |  |  |  |  |  |  | 4 |  |  | 1 |  |
| Trumpet |  |  |  |  |  |  |  |  |  | 7 |  |  |  |
| Violin |  |  |  |  |  |  |  |  |  |  | 10 |  |  |
| none |  |  | 2 |  |  | 2 |  | 1 | 1 |  |  | 113 | 33 |

## Instrument detection (98 images with instrument boxes)

| Instrument | Precision | Recall | F1 | TP | FP | FN |
|---|---:|---:|---:|---:|---:|---:|
| Acoustic guitar | 100.0% | 100.0% | 100.0% | 32 | 0 | 0 |
| Bass guitar | 100.0% | 100.0% | 100.0% | 17 | 0 | 0 |
| Drum kit | 100.0% | 100.0% | 100.0% | 19 | 0 | 0 |
| Electric guitar | 100.0% | 100.0% | 100.0% | 42 | 0 | 0 |
| Flute | 100.0% | 100.0% | 100.0% | 3 | 0 | 0 |
| Keyboard | 100.0% | 100.0% | 100.0% | 24 | 0 | 0 |
| Microphone | 100.0% | 100.0% | 100.0% | 52 | 0 | 0 |
| Saxophone | 100.0% | 100.0% | 100.0% | 10 | 0 | 0 |
| Trombone | 100.0% | 100.0% | 100.0% | 5 | 0 | 0 |
| Trumpet | 100.0% | 100.0% | 100.0% | 7 | 0 | 0 |
| Violin | 100.0% | 100.0% | 100.0% | 10 | 0 | 0 |
| **All** | 100.0% | 100.0% | 100.0% | 221 | 0 | 0 |

## Images with errors

- **dvids_959685/t0007.21s.jpg**: missed-person [audience] expected none
- **dvids_959685/t0038.36s.jpg**: missed-person [audience] expected none; missed-person [audience] expected none; missed-person [audience] expected none
- **dvids_959685/t0069.52s.jpg**: missed-person [audience] expected none; missed-person [audience] expected none; missed-person [audience] expected none
- **dvids_959685/t0092.88s.jpg**: missed-person [audience] expected none; missed-person [audience] expected none
- **dvids_959685/t0100.67s.jpg**: missed-person [audience] expected none; missed-person [audience] expected none
- **dvids_959685/t0131.82s.jpg**: missed-person [audience] expected none; missed-person [audience] expected none
- **dvids_699235/t0016.84s.jpg**: missed-person [audience] expected none
- **dvids_699235/t0071.41s.jpg**: missed-person [audience] expected none
- **dvids_699235/t0180.55s.jpg**: missed-person [audience] expected Microphone
- **dvids_699235/t0253.31s.jpg**: extra-person [audience] got none; extra-person [audience] got none; extra-person [audience] got none; extra-person [audience] got none; extra-person [audience] got none; extra-person [audience] got none; extra-person [audience] got none; extra-person [audience] got none; extra-person [audience] got none; extra-person [audience] got none; extra-person [audience] got none; extra-person [audience] got none; extra-person [audience] got none; extra-person [audience] got none; extra-person [audience] got none; extra-person [audience] got none; extra-person [audience] got none; extra-person [audience] got none; extra-person [audience] got none; extra-person [audience] got none; extra-person [audience] got none; extra-person [audience] got none; extra-person [audience] got none; extra-person [audience] got none; extra-person [audience] got none; extra-person [audience] got none
- **dvids_607030/t0260.00s.jpg**: wrong-instrument [assignment] expected Keyboard got none
- **dvids_607030/t0302.00s.jpg**: wrong-instrument [assignment] expected Microphone got Bass guitar; wrong-instrument [assignment] expected Bass guitar got none
- **dvids_607030/t0308.00s.jpg**: wrong-instrument [unknown] expected Microphone got none; extra-person [audience] got none; extra-person [audience] got none; extra-person [audience] got none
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
- **dvids_10742/t3010.36s.jpg**: missed-person [audience] expected none
- **dvids_10742/t6045.85s.jpg**: missed-person [audience] expected Microphone; missed-person [audience] expected none
- **dvids_10742/t6383.12s.jpg**: extra-person [audience] got none
- **dvids_10742/t7394.95s.jpg**: wrong-instrument [assignment] expected Keyboard got none; extra-person [audience] got Keyboard
- **dvids_10742/t7732.22s.jpg**: wrong-instrument [assignment] expected Keyboard got none; missed-person [audience] expected none; extra-person [audience] got none; extra-person [audience] got none; extra-person [audience] got none; extra-person [audience] got Keyboard
- **dvids_10742/t8744.05s.jpg**: wrong-instrument [assignment] expected Keyboard got none; extra-person [audience] got Keyboard
- **dvids_961415/t0045.33s.jpg**: missed-person [audience] expected none; missed-person [audience] expected none; missed-person [audience] expected none
- **dvids_961415/t0055.49s.jpg**: extra-instrument [assignment] expected none got Keyboard; wrong-instrument [assignment] expected Saxophone got none; extra-instrument [assignment] expected none got Saxophone; missed-person [audience] expected Keyboard; missed-person [audience] expected none
- **dvids_961415/t0075.81s.jpg**: wrong-instrument [unknown] expected Microphone got none
- **dvids_961415/t0136.75s.jpg**: missed-person [audience] expected none; missed-person [audience] expected none; missed-person [audience] expected none; missed-person [audience] expected none; missed-person [audience] expected none
- **dvids_940921/t0059.84s.jpg**: missed-person [audience] expected none; missed-person [audience] expected none; missed-person [audience] expected none
- **dvids_940921/t0150.72s.jpg**: wrong-instrument [assignment] expected Trombone got none; extra-instrument [assignment] expected none got Trombone; missed-person [audience] expected none
- **dvids_940921/t0211.31s.jpg**: missed-person [audience] expected none

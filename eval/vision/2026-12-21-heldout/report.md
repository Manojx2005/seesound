# Vision evaluation

- Mode: **model**
- Model: `Xenova/owlvit-base-patch32`
- Date: 2026-12-21T01:14:13.329Z
- Images: 119
- Settings: personThreshold=0.2, instrumentThreshold=0.1, nmsIou=0.45, personExpand=0.15, minAssociation=0.3, audienceLine=0.5, belowStage=0.35, matchIou=0.5

## Summary

| Metric | Value |
|---|---:|
| **Performer fully right** (found + right instrument + right position) | **16.5%** (57/345) |
| Person precision | 72.1% |
| Person recall | 54.8% |
| Person F1 | 62.3% |
| Mean box IoU (matched) | 0.84 |
| Instrument right, for found performers | 30.2% (57/189) |
| Instrument family right (e.g. any guitar for a guitar) | 50.8% (96/189) |
| Position right | 97.4% (184/189) |
| Audience removed (labelled audience) | 13.5% (51/378) |
| Model speed | 394 ms/image mean, 508 ms p95 (2.5 images/s) |
| Performer count exact | 53.8% (mean error 1.17) |

## Which stage the errors come from

| Cause | Errors |
|---|---:|
| threshold | 110 |
| detector | 109 |
| assignment | 103 |
| audience | 32 |
| unknown | 6 |
| position | 5 |
| nms | 1 |

## Instrument per performer (confusion)

| true ↓ / predicted → | Acoustic guitar | Bass guitar | Cello | Drum kit | Electric guitar | Flute | Keyboard | Microphone | Saxophone | Trombone | Trumpet | Violin | none | (missed) |
|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|
| Acoustic guitar | 2 |  |  |  | 13 |  |  | 1 |  |  |  |  | 1 | 1 |
| Bass guitar |  |  |  |  | 16 |  |  |  |  |  |  |  | 1 | 10 |
| Drum kit |  |  |  | 2 |  |  |  |  |  |  |  |  |  | 17 |
| Electric guitar | 1 | 3 |  |  | 19 |  |  |  |  |  |  |  | 3 | 18 |
| Flute |  |  | 1 |  |  |  |  |  |  |  |  |  |  | 1 |
| Keyboard |  | 3 |  |  |  |  | 8 | 4 |  |  |  |  |  | 12 |
| Microphone |  | 8 |  | 9 | 3 |  | 2 | 19 |  |  |  |  | 6 | 11 |
| Saxophone |  |  |  | 1 | 1 |  |  |  |  | 1 | 7 |  | 1 | 3 |
| Trombone | 1 |  |  |  | 1 |  |  |  | 1 |  | 6 |  |  | 6 |
| Trumpet |  |  |  |  |  |  |  |  |  |  | 3 |  |  | 5 |
| Violin |  | 2 |  |  |  |  |  |  |  |  |  | 3 | 4 | 3 |
| none | 2 | 5 | 2 | 3 | 3 |  | 2 | 2 |  |  | 10 | 2 | 1 | 69 |

## Instrument detection (112 images with instrument boxes)

| Instrument | Precision | Recall | F1 | TP | FP | FN |
|---|---:|---:|---:|---:|---:|---:|
| Acoustic guitar | 12.0% | 65.6% | 20.3% | 21 | 154 | 11 |
| Bass guitar | 7.6% | 75.0% | 13.8% | 18 | 219 | 6 |
| Cello | 0.0% | – | 0.0% | 0 | 177 | 0 |
| Drum kit | 5.4% | 22.9% | 8.7% | 8 | 140 | 27 |
| Electric guitar | 17.2% | 70.6% | 27.7% | 36 | 173 | 15 |
| Flute | 3.7% | 50.0% | 6.9% | 1 | 26 | 1 |
| Keyboard | 34.2% | 61.0% | 43.9% | 25 | 48 | 16 |
| Microphone | 5.5% | 35.4% | 9.5% | 17 | 294 | 31 |
| Saxophone | 5.9% | 69.2% | 10.8% | 9 | 144 | 4 |
| Trombone | 5.0% | 46.7% | 9.0% | 7 | 134 | 8 |
| Trumpet | 4.5% | 75.0% | 8.6% | 6 | 126 | 2 |
| Violin | 2.6% | 45.5% | 5.0% | 5 | 186 | 6 |
| **All** | 7.8% | 54.6% | 13.6% | 153 | 1821 | 127 |

## Images with errors

- **dvids_699235/t0016.84s.jpg**: wrong-instrument [assignment] expected Acoustic guitar got Electric guitar; extra-instrument [assignment] expected none got Acoustic guitar
- **dvids_699235/t0071.41s.jpg**: extra-instrument [assignment] expected none got Electric guitar; wrong-instrument [assignment] expected Electric guitar got Bass guitar; wrong-instrument [assignment] expected Bass guitar got Electric guitar
- **dvids_699235/t0107.79s.jpg**: wrong-instrument [assignment] expected Acoustic guitar got Electric guitar
- **dvids_699235/t0125.98s.jpg**: wrong-instrument [assignment] expected Acoustic guitar got Electric guitar
- **dvids_699235/t0180.55s.jpg**: missed-person [audience] expected Microphone; missed-person [threshold] expected Acoustic guitar
- **dvids_699235/t0198.74s.jpg**: wrong-instrument [assignment] expected Bass guitar got Electric guitar
- **dvids_699235/t0216.93s.jpg**: wrong-instrument [threshold] expected Acoustic guitar got Microphone
- **dvids_699235/t0326.07s.jpg**: wrong-instrument [assignment] expected Bass guitar got Electric guitar
- **dvids_699235/t0344.26s.jpg**: wrong-instrument [assignment] expected Acoustic guitar got Electric guitar
- **dvids_699235/t0453.41s.jpg**: wrong-instrument [assignment] expected Acoustic guitar got Electric guitar; wrong-instrument [assignment] expected Acoustic guitar got Electric guitar; wrong-instrument [assignment] expected Bass guitar got Electric guitar
- **dvids_699235/t0489.79s.jpg**: wrong-instrument [threshold] expected Acoustic guitar got none; wrong-instrument [assignment] expected Bass guitar got Electric guitar
- **dvids_699235/t0507.98s.jpg**: wrong-instrument [assignment] expected Bass guitar got Electric guitar
- **dvids_941848/t0010.22s.jpg**: wrong-instrument [assignment] expected Bass guitar got Electric guitar; extra-person [detector] got Drum kit
- **dvids_941848/t0054.37s.jpg**: wrong-instrument [assignment] expected Keyboard got Microphone; wrong-position [position] expected center got left
- **dvids_941848/t0098.53s.jpg**: wrong-instrument [detector] expected Microphone got none; missed-person [detector] expected Keyboard; missed-person [threshold] expected Keyboard; missed-person [detector] expected Drum kit; missed-person [threshold] expected Bass guitar
- **dvids_941848/t0120.61s.jpg**: missed-person [threshold] expected Electric guitar; missed-person [detector] expected Microphone; missed-person [threshold] expected Keyboard; missed-person [threshold] expected Microphone; missed-person [detector] expected Drum kit; missed-person [detector] expected Bass guitar; missed-person [threshold] expected Violin; extra-person [detector] got none; extra-person [audience] got none
- **dvids_941848/t0131.65s.jpg**: wrong-instrument [assignment] expected Electric guitar got Bass guitar; missed-person [threshold] expected none; extra-person [detector] got Electric guitar
- **dvids_941848/t0142.69s.jpg**: extra-instrument [assignment] expected none got Bass guitar; missed-person [detector] expected Keyboard; missed-person [threshold] expected none; extra-person [detector] got Keyboard
- **dvids_941848/t0153.73s.jpg**: wrong-instrument [assignment] expected Microphone got Keyboard; wrong-instrument [assignment] expected Microphone got Drum kit
- **dvids_941848/t0164.77s.jpg**: wrong-instrument [assignment] expected Microphone got Bass guitar; wrong-instrument [assignment] expected Keyboard got Bass guitar; wrong-instrument [assignment] expected Microphone got Drum kit; missed-person [threshold] expected Electric guitar
- **dvids_941848/t0175.81s.jpg**: extra-instrument [assignment] expected none got Keyboard; extra-instrument [assignment] expected none got Drum kit
- **dvids_941848/t0242.04s.jpg**: wrong-instrument [assignment] expected Keyboard got Microphone; wrong-instrument [assignment] expected Microphone got Drum kit
- **dvids_969894/t0009.00s.jpg**: missed-person [threshold] expected Electric guitar; missed-person [detector] expected Drum kit; missed-person [threshold] expected Microphone; missed-person [detector] expected Electric guitar; extra-person [audience] got Electric guitar
- **dvids_969894/t0027.00s.jpg**: wrong-instrument [detector] expected Microphone got none; missed-person [threshold] expected Electric guitar; missed-person [threshold] expected Electric guitar; extra-person [detector] got Microphone
- **dvids_969894/t0030.00s.jpg**: wrong-instrument [detector] expected Microphone got Bass guitar; missed-person [detector] expected Electric guitar
- **dvids_969894/t0075.00s.jpg**: wrong-instrument [detector] expected Microphone got none; wrong-instrument [detector] expected Electric guitar got none; wrong-instrument [detector] expected Violin got none; missed-person [threshold] expected Drum kit; missed-person [threshold] expected Violin; extra-person [audience] got none; extra-person [audience] got none; extra-person [audience] got none; extra-person [audience] got none; extra-person [audience] got none; extra-person [audience] got none; extra-person [audience] got none; extra-person [audience] got none
- **dvids_969894/t0081.00s.jpg**: wrong-instrument [detector] expected Electric guitar got none; wrong-instrument [detector] expected Microphone got none; wrong-instrument [detector] expected Violin got none; wrong-instrument [detector] expected Violin got none; missed-person [threshold] expected Drum kit; extra-person [audience] got none; extra-person [audience] got none; extra-person [audience] got none; extra-person [audience] got none; extra-person [audience] got none; extra-person [audience] got none; extra-person [audience] got none; extra-person [audience] got none; extra-person [audience] got none; extra-person [audience] got none
- **dvids_940921/t0019.44s.jpg**: missed-person [threshold] expected none
- **dvids_940921/t0059.84s.jpg**: missed-person [threshold] expected none; missed-person [threshold] expected none; missed-person [threshold] expected none; missed-person [threshold] expected none; missed-person [threshold] expected none; missed-person [threshold] expected none; missed-person [threshold] expected none; missed-person [threshold] expected none; missed-person [detector] expected none; missed-person [threshold] expected none
- **dvids_940921/t0090.13s.jpg**: missed-person [threshold] expected none
- **dvids_940921/t0110.33s.jpg**: extra-instrument [assignment] expected none got Trumpet; extra-instrument [assignment] expected none got Trumpet; missed-person [threshold] expected none; missed-person [detector] expected none; missed-person [detector] expected none
- **dvids_940921/t0150.72s.jpg**: wrong-instrument [assignment] expected Trombone got Trumpet; missed-person [detector] expected none; missed-person [threshold] expected none; missed-person [threshold] expected none; missed-person [threshold] expected none; missed-person [detector] expected none; missed-person [threshold] expected none; missed-person [threshold] expected none; missed-person [threshold] expected none; missed-person [threshold] expected none; missed-person [threshold] expected none; missed-person [threshold] expected none; missed-person [detector] expected none; missed-person [detector] expected none; missed-person [detector] expected none
- **dvids_940921/t0191.12s.jpg**: extra-instrument [assignment] expected none got Violin; wrong-instrument [assignment] expected Saxophone got Trombone; missed-person [detector] expected none; missed-person [threshold] expected none; extra-person [detector] got Trumpet
- **dvids_940921/t0211.31s.jpg**: wrong-instrument [assignment] expected Flute got Cello; missed-person [detector] expected none
- **dvids_940921/t0241.61s.jpg**: wrong-instrument [assignment] expected Bass guitar got Electric guitar
- **dvids_940921/t0251.71s.jpg**: wrong-instrument [assignment] expected Bass guitar got Electric guitar; wrong-position [position] expected right got center
- **dvids_940921/t0282.00s.jpg**: wrong-instrument [threshold] expected Saxophone got Drum kit; wrong-instrument [assignment] expected Trombone got Saxophone
- **dvids_940921/t0292.10s.jpg**: wrong-instrument [assignment] expected Saxophone got Trumpet; missed-person [threshold] expected Trombone; extra-person [detector] got Trumpet
- **dvids_940921/t0009.35s.jpg**: missed-person [threshold] expected Trumpet; missed-person [threshold] expected Flute; missed-person [threshold] expected Saxophone; missed-person [threshold] expected Saxophone; missed-person [detector] expected none; missed-person [threshold] expected none; missed-person [threshold] expected none; missed-person [threshold] expected none; missed-person [threshold] expected none; missed-person [threshold] expected none; missed-person [threshold] expected none; missed-person [threshold] expected none
- **dvids_940921/t0034.27s.jpg**: missed-person [threshold] expected none
- **dvids_940921/t0046.72s.jpg**: missed-person [threshold] expected none
- **dvids_940921/t0062.18s.jpg**: extra-instrument [assignment] expected none got Keyboard
- **dvids_940921/t0093.33s.jpg**: missed-person [threshold] expected none
- **dvids_940921/t0112.03s.jpg**: extra-instrument [assignment] expected none got Trumpet; missed-person [threshold] expected Trumpet
- **dvids_940921/t0115.25s.jpg**: missed-person [threshold] expected Trumpet
- **dvids_940921/t0121.48s.jpg**: missed-person [threshold] expected Trumpet
- **dvids_940921/t0146.40s.jpg**: extra-instrument [assignment] expected none got Violin; wrong-instrument [assignment] expected Trombone got Trumpet; extra-instrument [assignment] expected none got Trumpet; extra-instrument [assignment] expected none got Acoustic guitar; extra-instrument [assignment] expected none got Cello; extra-instrument [assignment] expected none got Trumpet; extra-instrument [assignment] expected none got Trumpet; extra-instrument [assignment] expected none got Trumpet; missed-person [detector] expected Trombone; missed-person [threshold] expected Saxophone; missed-person [audience] expected none; missed-person [detector] expected none; extra-person [detector] got Trumpet; extra-person [detector] got Trombone; extra-person [detector] got Cello; extra-person [detector] got Trumpet; extra-person [detector] got Violin
- **dvids_940921/t0155.63s.jpg**: extra-instrument [assignment] expected none got Cello; missed-person [threshold] expected Trombone; missed-person [threshold] expected Trumpet; missed-person [threshold] expected Trombone
- **dvids_940921/t0158.86s.jpg**: missed-person [threshold] expected Trombone; missed-person [threshold] expected none; missed-person [threshold] expected none; missed-person [threshold] expected none
- **dvids_940921/t0171.32s.jpg**: wrong-instrument [assignment] expected Saxophone got Trumpet; wrong-instrument [assignment] expected Saxophone got Trumpet; wrong-instrument [assignment] expected Trombone got Trumpet; extra-instrument [assignment] expected none got Trumpet; missed-person [threshold] expected Trombone; missed-person [threshold] expected none; missed-person [threshold] expected none; extra-person [detector] got Cello
- **dvids_940921/t0177.55s.jpg**: wrong-instrument [assignment] expected Trombone got Trumpet; wrong-instrument [assignment] expected Trombone got Acoustic guitar; wrong-instrument [assignment] expected Saxophone got Trumpet; extra-instrument [assignment] expected none got Trumpet; extra-instrument [assignment] expected none got Trumpet; wrong-instrument [assignment] expected Saxophone got Trumpet; missed-person [threshold] expected none; missed-person [detector] expected none
- **dvids_940921/t0193.01s.jpg**: wrong-instrument [assignment] expected Saxophone got Trumpet; wrong-instrument [detector] expected Trombone got Trumpet; wrong-position [position] expected center got left; extra-person [detector] got Trumpet; extra-person [detector] got Trumpet
- **dvids_940921/t0202.47s.jpg**: missed-person [nms] expected Drum kit; missed-person [threshold] expected none; extra-person [detector] got Microphone
- **dvids_940921/t0208.70s.jpg**: missed-person [detector] expected Drum kit; extra-person [detector] got Drum kit
- **dvids_940921/t0214.93s.jpg**: missed-person [threshold] expected none; missed-person [threshold] expected none; missed-person [detector] expected none; missed-person [threshold] expected none; extra-person [audience] got Cello; extra-person [detector] got Microphone
- **dvids_940921/t0264.77s.jpg**: wrong-instrument [assignment] expected Microphone got Drum kit; wrong-instrument [unknown] expected Microphone got Bass guitar
- **dvids_940921/t0271.00s.jpg**: wrong-instrument [unknown] expected Microphone got Drum kit; wrong-position [position] expected center got right; extra-person [detector] got Microphone
- **dvids_940921/t0277.23s.jpg**: wrong-instrument [assignment] expected Trombone got Electric guitar; wrong-instrument [assignment] expected Saxophone got Electric guitar
- **dvids_940921/t0302.15s.jpg**: wrong-instrument [assignment] expected Saxophone got Trumpet; wrong-instrument [assignment] expected Trombone got Trumpet; missed-person [threshold] expected none; missed-person [detector] expected Electric guitar; extra-person [detector] got Electric guitar
- **dvids_941848/t0012.54s.jpg**: wrong-instrument [assignment] expected Bass guitar got Electric guitar; extra-person [detector] got Electric guitar
- **dvids_941848/t0014.99s.jpg**: wrong-instrument [assignment] expected Violin got Bass guitar; wrong-instrument [assignment] expected Bass guitar got Electric guitar
- **dvids_941848/t0020.44s.jpg**: wrong-instrument [assignment] expected Violin got Bass guitar; wrong-instrument [assignment] expected Bass guitar got Electric guitar; extra-person [detector] got Drum kit
- **dvids_941848/t0025.89s.jpg**: wrong-instrument [assignment] expected Bass guitar got Electric guitar
- **dvids_941848/t0047.68s.jpg**: wrong-instrument [assignment] expected Keyboard got Bass guitar; missed-person [detector] expected Electric guitar; extra-person [detector] got Electric guitar
- **dvids_941848/t0056.13s.jpg**: wrong-instrument [assignment] expected Microphone got Bass guitar; wrong-instrument [assignment] expected Keyboard got Bass guitar
- **dvids_941848/t0058.58s.jpg**: wrong-instrument [assignment] expected Microphone got Electric guitar; wrong-instrument [assignment] expected Keyboard got Microphone; wrong-position [position] expected center got left; wrong-instrument [assignment] expected Electric guitar got Bass guitar
- **dvids_941848/t0099.73s.jpg**: missed-person [detector] expected Electric guitar; missed-person [threshold] expected Keyboard; missed-person [detector] expected Microphone; missed-person [detector] expected Drum kit; missed-person [threshold] expected Bass guitar; missed-person [detector] expected Microphone; extra-person [audience] got none; extra-person [audience] got none; extra-person [audience] got none
- **dvids_941848/t0102.18s.jpg**: wrong-instrument [detector] expected Microphone got none; missed-person [detector] expected Keyboard; missed-person [detector] expected none; extra-person [audience] got none; extra-person [audience] got none; extra-person [audience] got none; extra-person [audience] got none; extra-person [detector] got none; extra-person [audience] got none
- **dvids_941848/t0107.63s.jpg**: missed-person [threshold] expected Electric guitar; missed-person [threshold] expected Microphone; missed-person [detector] expected Keyboard; missed-person [threshold] expected Microphone; missed-person [threshold] expected Bass guitar; missed-person [threshold] expected Violin
- **dvids_941848/t0113.08s.jpg**: missed-person [threshold] expected Microphone; missed-person [threshold] expected Microphone; missed-person [threshold] expected Electric guitar
- **dvids_941848/t0121.53s.jpg**: wrong-instrument [detector] expected Violin got none; wrong-instrument [threshold] expected Microphone got Electric guitar
- **dvids_941848/t0123.98s.jpg**: missed-person [detector] expected Drum kit; extra-person [detector] got Drum kit
- **dvids_941848/t0132.43s.jpg**: wrong-instrument [unknown] expected Microphone got Electric guitar; missed-person [threshold] expected Bass guitar; missed-person [threshold] expected Drum kit; extra-person [detector] got Bass guitar; extra-person [detector] got Drum kit
- **dvids_941848/t0134.88s.jpg**: extra-instrument [assignment] expected none got Drum kit; missed-person [detector] expected none; extra-person [detector] got Bass guitar; extra-person [detector] got Bass guitar
- **dvids_941848/t0143.33s.jpg**: wrong-instrument [unknown] expected Microphone got Bass guitar; missed-person [threshold] expected Keyboard; missed-person [threshold] expected Drum kit; extra-person [detector] got Keyboard
- **dvids_941848/t0145.78s.jpg**: wrong-instrument [detector] expected Microphone got Drum kit; missed-person [threshold] expected Keyboard; missed-person [detector] expected Bass guitar; missed-person [detector] expected Drum kit; extra-person [detector] got Electric guitar
- **dvids_941848/t0151.23s.jpg**: wrong-instrument [assignment] expected Microphone got Drum kit; missed-person [threshold] expected none; extra-person [detector] got Electric guitar
- **dvids_941848/t0162.13s.jpg**: wrong-instrument [assignment] expected Microphone got Bass guitar; extra-instrument [assignment] expected none got Bass guitar
- **dvids_941848/t0167.58s.jpg**: wrong-instrument [assignment] expected Microphone got Drum kit; missed-person [threshold] expected Drum kit; missed-person [detector] expected Bass guitar; extra-person [detector] got Drum kit; extra-person [detector] got Electric guitar
- **dvids_941848/t0173.02s.jpg**: wrong-instrument [threshold] expected Microphone got Keyboard; wrong-instrument [assignment] expected Microphone got Drum kit; missed-person [detector] expected Bass guitar; extra-person [detector] got Bass guitar
- **dvids_941848/t0178.47s.jpg**: extra-instrument [assignment] expected none got Bass guitar; extra-instrument [assignment] expected none got Microphone; missed-person [detector] expected Electric guitar
- **dvids_941848/t0183.92s.jpg**: extra-instrument [assignment] expected none got Bass guitar; extra-instrument [assignment] expected none got Bass guitar; wrong-instrument [assignment] expected Electric guitar got Acoustic guitar
- **dvids_941848/t0194.82s.jpg**: extra-instrument [assignment] expected none got Electric guitar; missed-person [threshold] expected none; missed-person [detector] expected Drum kit; missed-person [threshold] expected Electric guitar; extra-person [detector] got Drum kit
- **dvids_941848/t0200.27s.jpg**: extra-instrument [assignment] expected none got Drum kit; missed-person [detector] expected Drum kit; missed-person [threshold] expected Electric guitar; extra-person [detector] got Drum kit
- **dvids_941848/t0222.07s.jpg**: wrong-instrument [assignment] expected Keyboard got Microphone; missed-person [threshold] expected none; extra-person [detector] got Bass guitar
- **dvids_941848/t0232.97s.jpg**: missed-person [detector] expected none
- **dvids_941848/t0238.42s.jpg**: missed-person [threshold] expected Bass guitar; missed-person [detector] expected none
- **dvids_941848/t0249.32s.jpg**: missed-person [detector] expected Keyboard; missed-person [threshold] expected none; extra-person [detector] got Keyboard; extra-person [detector] got Keyboard
- **dvids_941848/t0265.67s.jpg**: missed-person [threshold] expected Keyboard; extra-person [detector] got Microphone
- **dvids_941848/t0271.12s.jpg**: missed-person [detector] expected Keyboard; extra-person [detector] got Keyboard
- **dvids_941848/t0334.06s.jpg**: missed-person [threshold] expected none
- **dvids_699235/t0044.90s.jpg**: wrong-instrument [assignment] expected Bass guitar got Electric guitar; extra-instrument [assignment] expected none got Microphone; wrong-instrument [assignment] expected Acoustic guitar got Electric guitar; wrong-instrument [assignment] expected Acoustic guitar got Electric guitar
- **dvids_699235/t0067.34s.jpg**: wrong-instrument [assignment] expected Bass guitar got Electric guitar; extra-instrument [assignment] expected none got Electric guitar
- **dvids_699235/t0112.24s.jpg**: wrong-instrument [assignment] expected Bass guitar got Electric guitar
- **dvids_699235/t0134.69s.jpg**: wrong-instrument [assignment] expected Acoustic guitar got Electric guitar
- **dvids_699235/t0224.48s.jpg**: wrong-instrument [assignment] expected Acoustic guitar got Electric guitar
- **dvids_699235/t0448.96s.jpg**: wrong-instrument [assignment] expected Acoustic guitar got Electric guitar
- **dvids_969894/t0011.33s.jpg**: wrong-instrument [assignment] expected Microphone got Bass guitar; missed-person [detector] expected Electric guitar; missed-person [threshold] expected Electric guitar; extra-person [audience] got Acoustic guitar
- **dvids_969894/t0024.32s.jpg**: extra-person [detector] got Electric guitar
- **dvids_969894/t0029.99s.jpg**: wrong-instrument [detector] expected Microphone got Bass guitar; missed-person [detector] expected Electric guitar
- **dvids_969894/t0077.97s.jpg**: wrong-instrument [detector] expected Electric guitar got none; wrong-instrument [unknown] expected Bass guitar got none; wrong-instrument [unknown] expected Microphone got none; wrong-instrument [assignment] expected Acoustic guitar got Electric guitar; missed-person [threshold] expected Drum kit
- **dvids_969894/t0077.64s.jpg**: wrong-instrument [detector] expected Saxophone got none; wrong-instrument [threshold] expected Acoustic guitar got Electric guitar; missed-person [threshold] expected Microphone; missed-person [threshold] expected Drum kit; missed-person [threshold] expected Bass guitar

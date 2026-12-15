# Vision evaluation

- Mode: **model**
- Model: `Xenova/owlvit-base-patch32`
- Date: 2026-12-15T02:44:47.952Z
- Images: 100
- Settings: personThreshold=0.2, instrumentThreshold=0.1, nmsIou=0.45, personExpand=0.15, minAssociation=0.3, audienceLine=0.5, belowStage=0.35, matchIou=0.5

## Summary

| Metric | Value |
|---|---:|
| **Performer fully right** (found + right instrument + right position) | **18.3%** (64/349) |
| Person precision | 81.1% |
| Person recall | 50.4% |
| Person F1 | 62.2% |
| Mean box IoU (matched) | 0.84 |
| Instrument right, for found performers | 36.4% (64/176) |
| Instrument family right (e.g. any guitar for a guitar) | 52.3% (92/176) |
| Position right | 97.2% (171/176) |
| Audience removed (labelled audience) | 6.2% (23/371) |
| Model speed | 411 ms/image mean, 463 ms p95 (2.4 images/s) |
| Performer count exact | 51.0% (mean error 1.72) |

## Which stage the errors come from

| Cause | Errors |
|---|---:|
| threshold | 120 |
| assignment | 91 |
| detector | 89 |
| audience | 26 |
| position | 5 |

## Instrument per performer (confusion)

| true ↓ / predicted → | Acoustic guitar | Bass guitar | Cello | Drum kit | Electric guitar | Flute | Keyboard | Microphone | Saxophone | Trombone | Trumpet | Violin | none | (missed) |
|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|
| Acoustic guitar | 1 | 1 |  |  | 11 |  |  | 1 |  |  |  |  | 1 | 7 |
| Bass guitar |  |  |  |  | 10 |  |  |  |  |  |  |  | 1 | 4 |
| Drum kit |  |  |  | 4 |  |  |  |  |  |  |  |  |  | 8 |
| Electric guitar |  | 4 |  |  | 20 |  |  | 1 |  |  |  |  | 2 | 12 |
| Flute |  |  | 1 |  |  |  |  | 1 |  |  |  |  |  | 1 |
| Keyboard |  | 1 |  |  |  |  | 2 | 2 |  |  |  |  | 1 | 14 |
| Microphone |  | 2 |  | 4 | 1 | 1 | 1 | 23 |  |  |  |  | 6 | 16 |
| Saxophone |  |  |  | 1 | 1 |  |  |  |  | 1 | 3 |  |  | 4 |
| Trombone |  | 1 |  |  |  |  |  |  | 1 |  | 2 |  |  | 1 |
| Trumpet |  |  |  |  |  |  |  | 1 |  |  | 4 |  | 1 | 1 |
| Violin |  |  |  |  |  |  |  |  |  |  |  | 1 | 3 | 6 |
| none | 1 | 2 | 7 | 9 | 2 |  | 2 | 3 | 2 |  | 11 | 5 | 9 | 99 |

## Instrument detection (98 images with instrument boxes)

| Instrument | Precision | Recall | F1 | TP | FP | FN |
|---|---:|---:|---:|---:|---:|---:|
| Acoustic guitar | 14.4% | 71.9% | 24.0% | 23 | 137 | 9 |
| Bass guitar | 5.8% | 70.6% | 10.7% | 12 | 196 | 5 |
| Cello | 0.0% | – | 0.0% | 0 | 158 | 0 |
| Drum kit | 5.5% | 31.6% | 9.3% | 6 | 104 | 13 |
| Electric guitar | 17.6% | 76.2% | 28.6% | 32 | 150 | 10 |
| Flute | 4.0% | 33.3% | 7.1% | 1 | 24 | 2 |
| Keyboard | 17.9% | 50.0% | 26.4% | 12 | 55 | 12 |
| Microphone | 8.5% | 50.0% | 14.5% | 26 | 281 | 26 |
| Saxophone | 3.3% | 50.0% | 6.2% | 5 | 146 | 5 |
| Trombone | 3.5% | 100.0% | 6.8% | 5 | 138 | 0 |
| Trumpet | 1.8% | 28.6% | 3.4% | 2 | 107 | 5 |
| Violin | 1.2% | 20.0% | 2.3% | 2 | 162 | 8 |
| **All** | 7.1% | 57.0% | 12.6% | 126 | 1658 | 95 |

## Images with errors

- **dvids_842146/t0009.62s.jpg**: extra-instrument [assignment] expected none got Trumpet; wrong-instrument [assignment] expected Acoustic guitar got Electric guitar; extra-instrument [assignment] expected none got Drum kit
- **dvids_842146/t0039.58s.jpg**: wrong-instrument [assignment] expected Acoustic guitar got Electric guitar
- **dvids_842146/t0064.55s.jpg**: extra-instrument [assignment] expected none got Drum kit
- **dvids_842146/t0079.53s.jpg**: wrong-instrument [detector] expected Trumpet got none; wrong-instrument [assignment] expected Trombone got Bass guitar; wrong-instrument [assignment] expected Saxophone got Trumpet; wrong-instrument [detector] expected Trumpet got Microphone; wrong-instrument [assignment] expected Electric guitar got Bass guitar; extra-instrument [assignment] expected none got Trumpet; extra-person [audience] got Drum kit
- **dvids_842146/t0104.50s.jpg**: wrong-instrument [assignment] expected Electric guitar got Bass guitar; wrong-instrument [threshold] expected Saxophone got Electric guitar; wrong-instrument [assignment] expected Bass guitar got Electric guitar
- **dvids_842146/t0109.50s.jpg**: wrong-instrument [threshold] expected Microphone got none; wrong-instrument [threshold] expected Bass guitar got none; missed-person [threshold] expected none; missed-person [detector] expected Drum kit; extra-person [detector] got Drum kit
- **dvids_842146/t0129.47s.jpg**: extra-instrument [assignment] expected none got Drum kit
- **dvids_842146/t0139.46s.jpg**: wrong-instrument [assignment] expected Microphone got Flute; wrong-instrument [assignment] expected Acoustic guitar got Electric guitar; extra-instrument [assignment] expected none got Drum kit
- **dvids_959685/t0007.21s.jpg**: missed-person [threshold] expected Microphone; missed-person [threshold] expected none
- **dvids_959685/t0038.36s.jpg**: missed-person [threshold] expected none; missed-person [threshold] expected Microphone; missed-person [threshold] expected none; missed-person [threshold] expected none; missed-person [threshold] expected none; missed-person [threshold] expected none; missed-person [threshold] expected none; missed-person [detector] expected none
- **dvids_959685/t0069.52s.jpg**: extra-instrument [assignment] expected none got Trumpet; missed-person [detector] expected none; missed-person [audience] expected none; missed-person [detector] expected none; extra-person [detector] got Violin
- **dvids_959685/t0092.88s.jpg**: wrong-instrument [detector] expected Flute got Microphone; extra-instrument [assignment] expected none got Trumpet; missed-person [detector] expected none
- **dvids_959685/t0100.67s.jpg**: extra-instrument [assignment] expected none got Cello; missed-person [threshold] expected none; missed-person [threshold] expected none; extra-person [detector] got Trumpet
- **dvids_959685/t0108.46s.jpg**: missed-person [threshold] expected Saxophone; missed-person [threshold] expected none; missed-person [threshold] expected none
- **dvids_959685/t0131.82s.jpg**: extra-instrument [assignment] expected none got Trumpet; missed-person [audience] expected Flute; missed-person [threshold] expected none
- **dvids_959685/t0139.61s.jpg**: extra-instrument [assignment] expected none got Drum kit; wrong-position [position] expected center got left; extra-instrument [assignment] expected none got Drum kit
- **dvids_959685/t0194.13s.jpg**: extra-instrument [assignment] expected none got Drum kit; missed-person [threshold] expected none; missed-person [detector] expected none; extra-person [detector] got none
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
- **dvids_607030/t0254.00s.jpg**: missed-person [threshold] expected Keyboard
- **dvids_607030/t0260.00s.jpg**: missed-person [threshold] expected Keyboard
- **dvids_607030/t0272.00s.jpg**: wrong-instrument [assignment] expected Microphone got Drum kit
- **dvids_607030/t0290.00s.jpg**: wrong-instrument [assignment] expected Electric guitar got Microphone
- **dvids_607030/t0302.00s.jpg**: wrong-instrument [assignment] expected Microphone got Electric guitar; missed-person [detector] expected Bass guitar
- **dvids_607030/t0308.00s.jpg**: missed-person [detector] expected Keyboard; missed-person [detector] expected Drum kit; missed-person [detector] expected Microphone; missed-person [threshold] expected Electric guitar; missed-person [threshold] expected Electric guitar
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
- **dvids_10742/t0312.16s.jpg**: wrong-instrument [assignment] expected Acoustic guitar got Bass guitar; missed-person [detector] expected Acoustic guitar; extra-person [detector] got Electric guitar
- **dvids_10742/t0986.71s.jpg**: missed-person [detector] expected Violin; missed-person [detector] expected Acoustic guitar
- **dvids_10742/t1323.99s.jpg**: missed-person [threshold] expected Violin; missed-person [threshold] expected Acoustic guitar
- **dvids_10742/t1998.54s.jpg**: missed-person [threshold] expected Microphone
- **dvids_10742/t3010.36s.jpg**: wrong-instrument [assignment] expected Acoustic guitar got Electric guitar
- **dvids_10742/t4022.19s.jpg**: extra-instrument [assignment] expected none got Electric guitar; missed-person [threshold] expected Electric guitar
- **dvids_10742/t5371.29s.jpg**: missed-person [threshold] expected Saxophone; extra-person [detector] got Microphone; extra-person [detector] got Microphone
- **dvids_10742/t6045.85s.jpg**: missed-person [threshold] expected Violin; missed-person [threshold] expected Keyboard; missed-person [detector] expected none; extra-person [detector] got Bass guitar
- **dvids_10742/t6383.12s.jpg**: missed-person [detector] expected Microphone; missed-person [detector] expected Drum kit; missed-person [detector] expected Microphone; missed-person [detector] expected Electric guitar; missed-person [detector] expected Microphone; missed-person [detector] expected Microphone; missed-person [detector] expected Microphone; missed-person [detector] expected Keyboard
- **dvids_10742/t7057.67s.jpg**: wrong-instrument [assignment] expected Saxophone got Trumpet
- **dvids_10742/t7394.95s.jpg**: missed-person [detector] expected Acoustic guitar; missed-person [detector] expected Bass guitar; missed-person [threshold] expected Violin; missed-person [detector] expected Microphone; missed-person [detector] expected Keyboard
- **dvids_10742/t7732.22s.jpg**: extra-instrument [assignment] expected none got Violin; wrong-instrument [detector] expected Microphone got none; missed-person [detector] expected Acoustic guitar; extra-person [detector] got Electric guitar
- **dvids_10742/t8069.50s.jpg**: wrong-instrument [assignment] expected Acoustic guitar got Electric guitar; wrong-position [position] expected left got center
- **dvids_10742/t8744.05s.jpg**: missed-person [threshold] expected Acoustic guitar; missed-person [threshold] expected none; missed-person [threshold] expected Electric guitar; missed-person [detector] expected Keyboard
- **dvids_961415/t0014.86s.jpg**: wrong-instrument [threshold] expected Keyboard got none; extra-instrument [assignment] expected none got Microphone; missed-person [threshold] expected Microphone; missed-person [threshold] expected none; missed-person [threshold] expected none; missed-person [threshold] expected none; missed-person [threshold] expected none
- **dvids_961415/t0045.33s.jpg**: extra-instrument [assignment] expected none got Drum kit; extra-instrument [assignment] expected none got Microphone; extra-instrument [assignment] expected none got Bass guitar; extra-instrument [assignment] expected none got Keyboard; missed-person [audience] expected none; missed-person [detector] expected none; extra-person [detector] got Keyboard
- **dvids_961415/t0050.41s.jpg**: missed-person [threshold] expected none; missed-person [threshold] expected Keyboard; missed-person [threshold] expected none; missed-person [threshold] expected none; missed-person [threshold] expected none; missed-person [threshold] expected none; missed-person [threshold] expected none; missed-person [threshold] expected none; missed-person [threshold] expected none; missed-person [threshold] expected none; missed-person [threshold] expected none; missed-person [threshold] expected none; missed-person [threshold] expected none
- **dvids_961415/t0055.49s.jpg**: extra-instrument [assignment] expected none got Cello; extra-instrument [assignment] expected none got Microphone; missed-person [threshold] expected Saxophone; missed-person [threshold] expected Keyboard; missed-person [detector] expected none; missed-person [threshold] expected none; missed-person [threshold] expected none; missed-person [threshold] expected none; missed-person [threshold] expected none
- **dvids_961415/t0075.81s.jpg**: missed-person [threshold] expected Microphone; missed-person [threshold] expected Keyboard; missed-person [threshold] expected none; missed-person [detector] expected none; missed-person [threshold] expected none; missed-person [threshold] expected none; missed-person [threshold] expected none; missed-person [threshold] expected none; missed-person [detector] expected none; missed-person [threshold] expected none; missed-person [detector] expected none; missed-person [threshold] expected none
- **dvids_961415/t0080.88s.jpg**: extra-instrument [assignment] expected none got Trumpet; extra-instrument [assignment] expected none got Saxophone; extra-instrument [assignment] expected none got Cello; extra-instrument [assignment] expected none got Trumpet; extra-instrument [assignment] expected none got Cello; extra-instrument [assignment] expected none got Cello; extra-person [detector] got Acoustic guitar; extra-person [detector] got Cello
- **dvids_961415/t0106.28s.jpg**: missed-person [threshold] expected Trumpet; missed-person [threshold] expected Saxophone; missed-person [threshold] expected none; missed-person [detector] expected none; missed-person [threshold] expected none; missed-person [detector] expected none; missed-person [threshold] expected none; missed-person [threshold] expected none; missed-person [threshold] expected none; missed-person [detector] expected none
- **dvids_961415/t0136.75s.jpg**: extra-instrument [assignment] expected none got Violin; extra-instrument [assignment] expected none got Violin; extra-instrument [assignment] expected none got Saxophone; extra-instrument [assignment] expected none got Cello; extra-instrument [assignment] expected none got Violin; wrong-position [position] expected center got right; extra-instrument [assignment] expected none got Trumpet; extra-instrument [assignment] expected none got Cello; wrong-instrument [assignment] expected Trombone got Trumpet; extra-instrument [assignment] expected none got Trumpet; missed-person [threshold] expected none; missed-person [audience] expected none; extra-person [detector] got Saxophone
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

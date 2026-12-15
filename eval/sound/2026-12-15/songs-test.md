# SeeSound real-song chord evaluation · 2026-12-15

ChoCo chord charts. 371 excerpts of 40 s (test set); comping: arpeggio 93, piano 100, guitar 98, pad 80.

| Condition | Maj/min | Sevenths | Coverage | Accuracy when shown | Bass |
|---|---:|---:|---:|---:|---:|
| Clean | 0.686 | 0.627 | 0.871 | 0.718 | – |
| Room (RT60 0.8 s) | 0.676 | 0.604 | 0.894 | 0.672 | – |
| Crowd 10 dB SNR | 0.686 | 0.627 | 0.875 | 0.715 | – |
| Phone mic | 0.720 | 0.657 | 0.917 | 0.715 | – |
| Cheap phone mic | 0.755 | 0.678 | 0.954 | 0.702 | – |

Scores are duration-weighted over 100 ms decisions, as in harmony.md (mir_eval-style maj/min and sevenths).
Charts are expert annotations from ChoCo (Isophonics, USpop2002, RWC-Pop, Robbie Williams; CC BY 4.0),
rendered with a seeded synthetic band, so this measures the detector on real progressions and timings, not on real recordings.
## Before and after the learned chord prior (held-out test split, 371 songs)

| Condition | Maj/min before | Maj/min after | Change | Accuracy when shown before | after |
|---|---:|---:|---:|---:|---:|
| Clean | 0.638 | 0.686 | +4.8 | 0.667 | 0.718 |
| Room (RT60 0.8 s) | 0.612 | 0.676 | +6.4 | 0.610 | 0.672 |
| Crowd 10 dB SNR | 0.637 | 0.686 | +4.9 | 0.663 | 0.715 |
| Phone mic | 0.664 | 0.720 | +5.6 | 0.661 | 0.715 |
| Cheap phone mic | 0.691 | 0.755 | +6.4 | 0.641 | 0.702 |

"Before" is the uniform change penalty (0.16) with no quality prior. Prior variants on the same split (maj/min, clean / cheap phone): Billboard only 0.683 / 0.751; open mix (shipped) 0.686 / 0.755; open mix plus Chordonomicon 0.686 / 0.756. The weights were tuned on the dev split only.

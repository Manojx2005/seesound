# SeeSound real-song chord evaluation · 2026-12-16

ChoCo chord charts. 371 excerpts of 40 s (test set); comping: arpeggio 93, piano 100, guitar 98, pad 80.

| Condition | Maj/min | Sevenths | Coverage | Accuracy when shown | Bass |
|---|---:|---:|---:|---:|---:|
| Clean | 0.694 | 0.634 | 0.880 | 0.719 | – |
| Room (RT60 0.8 s) | 0.685 | 0.612 | 0.902 | 0.673 | – |
| Crowd 10 dB SNR | 0.695 | 0.635 | 0.884 | 0.717 | – |
| Phone mic | 0.725 | 0.661 | 0.921 | 0.717 | – |
| Cheap phone mic | 0.755 | 0.678 | 0.954 | 0.702 | – |

Scores are duration-weighted over 100 ms decisions, as in harmony.md (mir_eval-style maj/min and sevenths).
Charts are expert annotations from ChoCo (Isophonics, USpop2002, RWC-Pop, Robbie Williams; CC BY 4.0),
rendered with a seeded synthetic band, so this measures the detector on real progressions and timings, not on real recordings.

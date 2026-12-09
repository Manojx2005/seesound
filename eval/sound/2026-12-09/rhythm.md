# SeeSound rhythm evaluation · 2026-12-09

generated rhythm fixtures · 48000 Hz mono audio.

| Condition | Tempo Acc1 | Tempo Acc2 | Beat F1 | Clarity ordering | Syncopation ordering | Beat strength correlation | Tracker µs/chunk | Tempo & grid µs/chunk | Strength µs/chunk |
|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|
| Clean | 1.000 | 1.000 | 0.953 | 1.000 | 1.000 | 0.947 | 705.785 | 7.913 | 0.417 |
| 20 dB SNR | 1.000 | 1.000 | 0.951 | 1.000 | 1.000 | 0.954 | 1435.941 | 8.364 | 0.839 |
| 10 dB SNR | 1.000 | 1.000 | 0.943 | 1.000 | 1.000 | 0.949 | 1650.213 | 9.414 | 0.436 |
| 5 dB SNR | 1.000 | 1.000 | 0.946 | 1.000 | 1.000 | 0.964 | 2489.882 | 13.071 | 0.779 |
| RT60 0.6 s | 1.000 | 1.000 | 0.957 | 1.000 | 1.000 | 0.914 | 2379.831 | 13.596 | 0.674 |
| RT60 1.5 s | 1.000 | 1.000 | 0.957 | 1.000 | 1.000 | 0.908 | 1669.799 | 8.527 | 0.571 |
| RT60 3 s | 0.909 | 1.000 | 0.941 | 1.000 | 0.000 | 0.925 | 2594.348 | 13.740 | 0.589 |
| -30 dB gain | 1.000 | 1.000 | 0.970 | 1.000 | 1.000 | 0.947 | 1899.179 | 12.182 | 0.584 |
| -50 dB gain | 1.000 | 1.000 | 0.960 | 1.000 | 1.000 | 0.947 | 1029.757 | 13.490 | 0.900 |
| Clipping | 1.000 | 1.000 | 0.938 | 1.000 | 1.000 | 0.901 | 1876.034 | 12.187 | 0.694 |
| Phone mic | 1.000 | 1.000 | 0.960 | 1.000 | 1.000 | 0.949 | 1512.026 | 8.265 | 0.488 |

Acc1 uses ±4% tolerance. Acc2 also accepts half, double, third and triple tempo. Beat F1 uses ±70 ms with the first 3.2 seconds excluded for warm-up. The tracker timing includes the existing harmony work. [Tempo accuracy](https://doi.org/10.5334/tismir.43) · [Beat metrics](https://mir-eval.readthedocs.io/latest/api/beat.html)

See the JSON for per-clip alternatives, false pulses and octave errors. The generated report uses no recordings from Ballroom or GTZAN-Rhythm.

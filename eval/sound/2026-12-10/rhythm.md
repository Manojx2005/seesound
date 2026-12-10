# SeeSound rhythm evaluation · 2026-12-10

generated rhythm fixtures · 48000 Hz mono audio.

| Condition | Tempo Acc1 | Tempo Acc2 | Beat F1 | Flash timing p95 (ms) | Clarity ordering | Syncopation ordering | Beat strength correlation | Tracker µs/chunk | Tempo & grid µs/chunk | Strength µs/chunk |
|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|
| Clean | 1.000 | 1.000 | 0.960 | 15.945 | 1.000 | 1.000 | 0.945 | 315.642 | 6.237 | 0.305 |
| 20 dB SNR | 1.000 | 1.000 | 0.977 | 18.392 | 1.000 | 1.000 | 0.949 | 330.507 | 4.879 | 0.166 |
| 10 dB SNR | 1.000 | 1.000 | 0.977 | 23.688 | 1.000 | 1.000 | 0.957 | 821.363 | 10.138 | 0.444 |
| 5 dB SNR | 1.000 | 1.000 | 0.969 | 26.782 | 1.000 | 1.000 | 0.937 | 800.690 | 9.820 | 0.380 |
| RT60 0.6 s | 1.000 | 1.000 | 0.977 | 18.105 | 1.000 | 1.000 | 0.932 | 775.296 | 9.565 | 0.608 |
| RT60 1.5 s | 1.000 | 1.000 | 0.983 | 29.334 | 1.000 | 1.000 | 0.905 | 905.421 | 10.735 | 0.497 |
| RT60 3 s | 0.909 | 1.000 | 0.960 | 47.648 | 1.000 | 0.000 | 0.936 | 993.288 | 11.760 | 0.584 |
| -30 dB gain | 1.000 | 1.000 | 0.980 | 15.325 | 1.000 | 1.000 | 0.945 | 778.404 | 11.676 | 0.480 |
| -50 dB gain | 1.000 | 1.000 | 0.977 | 12.665 | 1.000 | 1.000 | 0.945 | 481.724 | 11.211 | 0.839 |
| Clipping | 1.000 | 1.000 | 0.954 | 14.673 | 1.000 | 1.000 | 0.906 | 851.667 | 11.094 | 0.502 |
| Phone mic | 1.000 | 1.000 | 0.967 | 15.265 | 1.000 | 1.000 | 0.946 | 824.628 | 10.434 | 0.490 |

Acc1 uses ±4% tolerance. Acc2 also accepts half, double, third and triple tempo. Beat F1 uses ±70 ms with the first 3.2 seconds excluded for warm-up. The tracker timing includes the existing harmony work. [Tempo accuracy](https://doi.org/10.5334/tismir.43) · [Beat metrics](https://mir-eval.readthedocs.io/latest/api/beat.html)

Flash timing estimates when a matched beat can be displayed given the capture-chunk boundaries. It excludes hardware, browser paint and speaker latency. The JSON includes per-clip timing and alternative tempos.

# SeeSound note evaluation · 2026-12-09
Transcriber: Spectral estimate. Audio: generated scores at 48000 Hz.
| Condition | Precision | Recall | Onset F1 | Onset + offset F1 | Spelling on matches | Pitch height MAE (semitones) | Pitch coverage | ms/window | Core % | Median latency (ms) |
|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|
| Clean | 1.000 | 1.000 | 1.000 | 1.000 | 1.000 | 0.002 | 14/14 | 29.321 | 3.418 | 1178.395 |
| 20 dB SNR | 0.786 | 0.688 | 0.733 | 0.733 | 1.000 | 0.085 | 14/14 | 32.940 | 3.840 | 1234.634 |
| 10 dB SNR | 1.000 | 0.875 | 0.933 | 0.867 | 1.000 | 0.067 | 14/14 | 26.622 | 3.103 | 1218.361 |
| 5 dB SNR | 1.000 | 0.875 | 0.933 | 0.867 | 1.000 | 0.061 | 14/14 | 26.258 | 3.061 | 1214.119 |
| RT60 0.6 s | 0.933 | 0.875 | 0.903 | 0.258 | 1.000 | 0.052 | 14/14 | 41.064 | 4.787 | 1186.069 |
| RT60 1.5 s | 0.737 | 0.875 | 0.800 | 0.114 | 1.000 | 0.353 | 14/14 | 48.262 | 5.626 | 1068.876 |
| RT60 3 s | 0.737 | 0.875 | 0.800 | 0.057 | 1.000 | 0.029 | 14/14 | 50.179 | 5.849 | 1075.467 |
| -30 dB gain | 1.000 | 1.000 | 1.000 | 1.000 | 1.000 | 0.002 | 14/14 | 42.317 | 4.933 | 1218.593 |
| -50 dB gain | 0.000 | 0.000 | 0.000 | 0.000 | — | — | 0/14 | 10.195 | 1.188 | — |
| Clipping | 1.000 | 1.000 | 1.000 | 1.000 | 1.000 | 0.002 | 14/14 | 40.641 | 4.737 | 1195.991 |
| Phone mic | 1.000 | 1.000 | 1.000 | 1.000 | 1.000 | 0.002 | 14/14 | 48.819 | 5.691 | 1199.786 |

Matching uses one-to-one onset ±50 ms and pitch ±50 cents. Offset scoring also requires the larger of ±50 ms or 20% of reference duration. Spelling uses matched notes and authored key context. Pitch error excludes unavailable samples and shows coverage separately. The detuned clip supplies its authored offset to isolate note rounding. Timing excludes browser scheduling, model download and model initialization.

The fixtures are original symbolic phrases rendered with generated partials. SoundFont and real-instrument recordings remain separate validation work.

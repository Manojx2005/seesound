# SeeSound note evaluation · 2026-12-10
Transcriber: Spectral estimate. Audio: generated scores at 48000 Hz.
| Condition | Precision | Recall | Onset F1 | Onset + key-up F1 | Onset + sustained end F1 | Spelling on matches | Pitch height MAE (semitones) | Pitch coverage | ms/window | Core % | Median latency (ms) |
|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|
| Clean | 1.000 | 1.000 | 1.000 | 1.000 | — | 1.000 | 0.002 | 14/14 | 20.210 | 2.356 | 1173.913 |
| 20 dB SNR | 0.813 | 0.813 | 0.813 | 0.813 | — | 1.000 | 0.055 | 14/14 | 22.671 | 2.643 | 1223.988 |
| 10 dB SNR | 1.000 | 1.000 | 1.000 | 1.000 | — | 1.000 | 0.041 | 14/14 | 20.284 | 2.364 | 1207.766 |
| 5 dB SNR | 1.000 | 0.875 | 0.933 | 0.867 | — | 1.000 | 0.061 | 14/14 | 24.343 | 2.837 | 1214.933 |
| RT60 0.6 s | 1.000 | 1.000 | 1.000 | 0.938 | — | 1.000 | 0.058 | 14/14 | 18.208 | 2.122 | 1176.870 |
| RT60 1.5 s | 0.889 | 1.000 | 0.941 | 0.588 | — | 1.000 | 0.355 | 14/14 | 35.300 | 4.115 | 1195.872 |
| RT60 3 s | 0.824 | 0.875 | 0.848 | 0.303 | — | 1.000 | 0.028 | 14/14 | 47.152 | 5.496 | 1195.154 |
| -30 dB gain | 1.000 | 1.000 | 1.000 | 1.000 | — | 1.000 | 0.002 | 14/14 | 39.656 | 4.622 | 1193.701 |
| -50 dB gain | 1.000 | 1.000 | 1.000 | 1.000 | — | 1.000 | 0.002 | 14/14 | 40.520 | 4.723 | 1181.634 |
| Clipping | 1.000 | 1.000 | 1.000 | 1.000 | — | 1.000 | 0.002 | 14/14 | 36.780 | 4.287 | 1193.317 |
| Phone mic | 1.000 | 1.000 | 1.000 | 1.000 | — | 1.000 | 0.002 | 14/14 | 39.785 | 4.637 | 1196.988 |

Matching uses one-to-one onset ±50 ms and pitch ±50 cents. Offset scoring also requires the larger of ±50 ms or 20% of reference duration. Spelling uses matched notes and authored key context. Pitch error excludes unavailable samples and shows coverage separately. The detuned clip supplies its authored offset to isolate note rounding. Timing excludes browser scheduling, model download and model initialization.

The fixtures are original symbolic phrases rendered with generated partials. SoundFont and real-instrument recordings remain separate validation work.

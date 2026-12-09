# SeeSound note evaluation · 2026-12-09
Transcriber: Basic Pitch ONNX. Audio: generated scores at 48000 Hz.
| Condition | Precision | Recall | Onset F1 | Onset + offset F1 | Spelling on matches | Pitch height MAE (semitones) | Pitch coverage | ms/window | Core % | Median latency (ms) |
|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|
| Clean | 1.000 | 1.000 | 1.000 | 0.875 | 1.000 | 0.234 | 14/14 | 56.509 | 6.587 | 1200.316 |
| 20 dB SNR | 1.000 | 1.000 | 1.000 | 0.875 | 1.000 | 0.252 | 14/14 | 50.807 | 5.922 | 1207.580 |
| 10 dB SNR | 1.000 | 1.000 | 1.000 | 0.875 | 1.000 | 0.282 | 14/14 | 97.760 | 11.395 | 1259.474 |
| 5 dB SNR | 0.941 | 1.000 | 0.970 | 0.909 | 1.000 | 0.282 | 13/14 | 163.370 | 19.043 | 1253.235 |
| RT60 0.6 s | 0.842 | 1.000 | 0.914 | 0.171 | 1.000 | 0.342 | 14/14 | 157.105 | 18.313 | 1169.809 |
| RT60 1.5 s | 0.727 | 1.000 | 0.842 | 0.316 | 1.000 | 0.829 | 14/14 | 147.110 | 17.148 | 1208.352 |
| RT60 3 s | 0.667 | 1.000 | 0.800 | 0.300 | 1.000 | 1.208 | 14/14 | 198.513 | 23.140 | 1044.900 |
| -30 dB gain | 0.889 | 1.000 | 0.941 | 0.824 | 1.000 | 0.604 | 14/14 | 195.709 | 22.813 | 1356.294 |
| -50 dB gain | 1.000 | 1.000 | 1.000 | 0.875 | 1.000 | 0.269 | 14/14 | 165.572 | 19.300 | 1318.581 |
| Clipping | 1.000 | 0.938 | 0.968 | 0.774 | 1.000 | 0.248 | 14/14 | 169.710 | 19.782 | 1270.463 |
| Phone mic | 1.000 | 1.000 | 1.000 | 0.875 | 1.000 | 0.483 | 14/14 | 235.308 | 27.429 | 1324.321 |

Matching uses one-to-one onset ±50 ms and pitch ±50 cents. Offset scoring also requires the larger of ±50 ms or 20% of reference duration. Spelling uses matched notes and authored key context. Pitch error excludes unavailable samples and shows coverage separately. The detuned clip supplies its authored offset to isolate note rounding. Timing excludes browser scheduling, model download and model initialization.

The fixtures are original symbolic phrases rendered with generated partials. SoundFont and real-instrument recordings remain separate validation work.

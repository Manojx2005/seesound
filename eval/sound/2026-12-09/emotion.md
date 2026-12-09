# SeeSound emotion evaluation · 2026-12-09

generated emotion probes · 48000 Hz mono audio.

## Heuristic fallback probes

| Condition | Valence checks | Arousal ordering | Silence gating | Estimate µs/hop |
|---|---:|---:|---:|---:|
| Clean | 1.000 | 1.000 | 1.000 | 3.678 |
| 20 dB SNR | 1.000 | 1.000 | 1.000 | 2.256 |
| 10 dB SNR | 1.000 | 1.000 | 1.000 | 2.486 |
| 5 dB SNR | 1.000 | 1.000 | 1.000 | 4.886 |
| RT60 0.6 s | 1.000 | 1.000 | 1.000 | 3.175 |
| RT60 1.5 s | 1.000 | 1.000 | 1.000 | 2.311 |
| RT60 3 s | 1.000 | 1.000 | 1.000 | 2.475 |
| -30 dB gain | 1.000 | 1.000 | 1.000 | 1.537 |
| -50 dB gain | 1.000 | 1.000 | 1.000 | 1.821 |
| Clipping | 1.000 | 1.000 | 1.000 | 2.542 |
| Phone mic | 1.000 | 1.000 | 1.000 | 2.022 |

## CLAP descriptor embeddings

| Prompts | Dim | Min self-similarity | Max off-diagonal similarity | Scoring µs/result |
|---:|---:|---:|---:|---:|
| 8 | 512 | 1.000 | 0.744 | 50.346 |

## Fitted CLAP affect head (synthetic contract check)

| Clips | Valence r | Valence RMSE | Arousal r | Arousal RMSE | Inference µs/result |
|---:|---:|---:|---:|---:|---:|
| 40 | 1.000 | 0.000 | 1.000 | 0.000 | 16.330 |

Real DEAM/PMEmo training and held-out correlation, live browser CLAP inference, and expert/synesthete descriptor ratings remain pending. `affect.*` and `descriptor.*` stay `unverified`.

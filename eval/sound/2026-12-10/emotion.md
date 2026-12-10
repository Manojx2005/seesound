# SeeSound emotion evaluation · 2026-12-10

generated emotion probes · 48000 Hz mono audio.

## Heuristic fallback probes

| Condition | Valence checks | Arousal ordering | Silence gating | Estimate µs/hop |
|---|---:|---:|---:|---:|
| Clean | 1.000 | 1.000 | 1.000 | 4.952 |
| 20 dB SNR | 1.000 | 1.000 | 1.000 | 2.698 |
| 10 dB SNR | 1.000 | 1.000 | 1.000 | 7.263 |
| 5 dB SNR | 1.000 | 1.000 | 1.000 | 8.922 |
| RT60 0.6 s | 1.000 | 1.000 | 1.000 | 5.668 |
| RT60 1.5 s | 1.000 | 1.000 | 1.000 | 7.743 |
| RT60 3 s | 1.000 | 1.000 | 1.000 | 6.977 |
| -30 dB gain | 1.000 | 1.000 | 1.000 | 6.652 |
| -50 dB gain | 1.000 | 1.000 | 1.000 | 6.896 |
| Clipping | 1.000 | 1.000 | 1.000 | 7.204 |
| Phone mic | 1.000 | 1.000 | 1.000 | 7.349 |

## CLAP descriptor embeddings

| Prompts | Dim | Min self-similarity | Max off-diagonal similarity | Scoring µs/result |
|---:|---:|---:|---:|---:|
| 8 | 512 | 1.000 | 0.744 | 110.057 |

## Fitted CLAP affect head (synthetic contract check)

| Clips | Valence r | Valence RMSE | Arousal r | Arousal RMSE | Inference µs/result |
|---:|---:|---:|---:|---:|---:|
| 40 | 1.000 | 0.000 | 1.000 | 0.000 | 25.015 |

The fitted head and the listener evaluation test different estimators. Descriptor prompts require separate listener ratings.

# SeeSound harmony evaluation · 2026-12-10
generated harmony fixtures · 48000 Hz mono.
| Condition | Maj/min WCSR | Sevenths WCSR | Full vocabulary WCSR | Chord coverage | Accuracy when shown | Inversion agreement | Bass agreement | Dyad intervals | Consonance ordering | Tension ordering | Change-rate relative error | MIREX key | Mode sign |
|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|
| Clean | 0.899 | 0.898 | 0.905 | 0.971 | 0.932 | 0.905 | 0.914 | 1.000 | 1.000 | 1.000 | 0.091 | 1.000 | 1.000 |
| 20 dB SNR | 0.899 | 0.898 | 0.905 | 0.969 | 0.934 | 0.905 | 0.915 | 1.000 | 1.000 | 1.000 | 0.091 | 1.000 | 1.000 |
| 10 dB SNR | 0.899 | 0.897 | 0.904 | 0.972 | 0.930 | 0.904 | 0.913 | 1.000 | 1.000 | 1.000 | 0.091 | 1.000 | 1.000 |
| 5 dB SNR | 0.897 | 0.893 | 0.900 | 0.968 | 0.930 | 0.899 | 0.909 | 1.000 | 1.000 | 1.000 | 0.091 | 1.000 | 1.000 |
| RT60 0.6 s | 0.830 | 0.767 | 0.788 | 0.960 | 0.821 | 0.778 | 0.910 | 1.000 | 1.000 | 1.000 | 0.091 | 0.967 | 0.958 |
| RT60 1.5 s | 0.790 | 0.754 | 0.772 | 0.964 | 0.801 | 0.762 | 0.906 | 1.000 | 1.000 | 1.000 | 0.182 | 1.000 | 1.000 |
| RT60 3 s | 0.848 | 0.815 | 0.830 | 0.964 | 0.861 | 0.820 | 0.902 | 1.000 | 0.933 | 1.000 | 0.091 | 1.000 | 1.000 |
| -30 dB gain | 0.899 | 0.898 | 0.905 | 0.971 | 0.932 | 0.905 | 0.914 | 1.000 | 1.000 | 1.000 | 0.091 | 1.000 | 1.000 |
| -50 dB gain | 0.899 | 0.898 | 0.905 | 0.971 | 0.932 | 0.905 | 0.914 | 1.000 | 1.000 | 1.000 | 0.091 | 1.000 | 1.000 |
| Clipping | 0.899 | 0.897 | 0.904 | 0.966 | 0.936 | 0.904 | 0.914 | 1.000 | 0.933 | 1.000 | 0.091 | 1.000 | 1.000 |
| Phone mic | 0.896 | 0.895 | 0.902 | 0.963 | 0.937 | 0.895 | 0.911 | 1.000 | 1.000 | 1.000 | 0.091 | 1.000 | 1.000 |

## Key profiles
| Condition | Krumhansl–Schmuckler | Temperley | Albrecht–Shanahan |
|---|---:|---:|---:|
| Clean | 1.000 | 1.000 | 1.000 |
| 20 dB SNR | 1.000 | 1.000 | 1.000 |
| 10 dB SNR | 1.000 | 1.000 | 1.000 |
| 5 dB SNR | 1.000 | 1.000 | 1.000 |
| RT60 0.6 s | 0.967 | 1.000 | 1.000 |
| RT60 1.5 s | 1.000 | 1.000 | 1.000 |
| RT60 3 s | 1.000 | 1.000 | 1.000 |
| -30 dB gain | 1.000 | 1.000 | 1.000 |
| -50 dB gain | 1.000 | 1.000 | 1.000 |
| Clipping | 1.000 | 1.000 | 1.000 |
| Phone mic | 1.000 | 1.000 | 1.000 |

Live profile: krumhansl-schmuckler. Key clarity requires expert ratings. Key scoring uses exact key, dominant, relative and parallel credits. [MIREX key scoring](https://mir-eval.readthedocs.io/latest/api/key.html)

## Cost
| Operation | µs per 1024-sample capture hop |
|---|---:|
| harmony spectrum | 108.529 |
| harmony chroma | 2.688 |
| pitch.bass | 0.594 |
| harmony.key | 1.846 |
| harmony.chord | 31.049 |
| harmony.changeRate | 0.701 |
| harmony.intervals | 3.709 |
| harmony.consonance | 0.977 |
| harmony.tension | 3.529 |
| harmony total | 179.708 |

Chord scores are duration-weighted across the authored pitch sets. The 100 ms decision stream includes startup and chord change lag. Bass agreement compares the estimated octave as well as pitch class. Dyad and tension probes use generated partials. The per-clip JSON records chord substitutions, missing bass estimates and key error classes. [Chord evaluation vocabulary](https://mir-eval.readthedocs.io/latest/api/chord.html)

Coverage measures how often a chord is shown in annotated passages. Accuracy when shown measures agreement on those readings.

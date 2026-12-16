# SeeSound harmony evaluation · 2026-12-15
generated harmony fixtures · 48000 Hz mono.
| Condition | Maj/min WCSR | Sevenths WCSR | Full vocabulary WCSR | Chord coverage | Accuracy when shown | Inversion agreement | Bass agreement | Dyad intervals | Consonance ordering | Tension ordering | Change-rate relative error | MIREX key | Mode sign |
|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|
| Clean | 0.891 | 0.883 | 0.892 | 0.972 | 0.918 | 0.889 | 0.914 | 1.000 | 1.000 | 1.000 | 0.091 | 1.000 | 1.000 |
| 20 dB SNR | 0.892 | 0.884 | 0.892 | 0.970 | 0.920 | 0.888 | 0.915 | 1.000 | 1.000 | 1.000 | 0.091 | 1.000 | 1.000 |
| 10 dB SNR | 0.891 | 0.882 | 0.891 | 0.973 | 0.916 | 0.888 | 0.913 | 1.000 | 1.000 | 1.000 | 0.091 | 1.000 | 1.000 |
| 5 dB SNR | 0.890 | 0.881 | 0.889 | 0.971 | 0.916 | 0.882 | 0.905 | 1.000 | 1.000 | 1.000 | 0.091 | 1.000 | 1.000 |
| RT60 0.6 s | 0.857 | 0.774 | 0.794 | 0.966 | 0.822 | 0.781 | 0.906 | 1.000 | 1.000 | 1.000 | 0.091 | 1.000 | 1.000 |
| RT60 1.5 s | 0.838 | 0.778 | 0.797 | 0.973 | 0.819 | 0.782 | 0.906 | 1.000 | 1.000 | 1.000 | 0.091 | 1.000 | 1.000 |
| RT60 3 s | 0.830 | 0.812 | 0.828 | 0.970 | 0.853 | 0.809 | 0.894 | 1.000 | 0.933 | 1.000 | 0.091 | 1.000 | 1.000 |
| -30 dB gain | 0.891 | 0.883 | 0.892 | 0.972 | 0.918 | 0.889 | 0.914 | 1.000 | 1.000 | 1.000 | 0.091 | 1.000 | 1.000 |
| -50 dB gain | 0.891 | 0.883 | 0.892 | 0.972 | 0.918 | 0.889 | 0.914 | 1.000 | 1.000 | 1.000 | 0.091 | 1.000 | 1.000 |
| Clipping | 0.890 | 0.882 | 0.890 | 0.965 | 0.922 | 0.887 | 0.914 | 1.000 | 0.933 | 1.000 | 0.091 | 1.000 | 1.000 |
| Phone mic | 0.886 | 0.886 | 0.894 | 0.963 | 0.928 | 0.885 | 0.911 | 1.000 | 1.000 | 1.000 | 0.091 | 1.000 | 1.000 |
| Cheap phone mic | 0.876 | 0.866 | 0.876 | 0.974 | 0.900 | 0.319 | 0.091 | 1.000 | 1.000 | 1.000 | 0.091 | 1.000 | 1.000 |

## Key profiles
| Condition | Krumhansl–Schmuckler | Temperley | Albrecht–Shanahan |
|---|---:|---:|---:|
| Clean | 1.000 | 1.000 | 1.000 |
| 20 dB SNR | 1.000 | 1.000 | 1.000 |
| 10 dB SNR | 1.000 | 1.000 | 1.000 |
| 5 dB SNR | 1.000 | 1.000 | 1.000 |
| RT60 0.6 s | 1.000 | 1.000 | 1.000 |
| RT60 1.5 s | 1.000 | 1.000 | 1.000 |
| RT60 3 s | 1.000 | 1.000 | 1.000 |
| -30 dB gain | 1.000 | 1.000 | 1.000 |
| -50 dB gain | 1.000 | 1.000 | 1.000 |
| Clipping | 1.000 | 1.000 | 1.000 |
| Phone mic | 1.000 | 1.000 | 1.000 |
| Cheap phone mic | 1.000 | 1.000 | 1.000 |

Live profile: krumhansl-schmuckler. Key clarity requires expert ratings. Key scoring uses exact key, dominant, relative and parallel credits. [MIREX key scoring](https://mir-eval.readthedocs.io/latest/api/key.html)

## Cost
| Operation | µs per 1024-sample capture hop |
|---|---:|
| harmony spectrum | 33.841 |
| harmony chroma | 0.538 |
| pitch.bass | 0.131 |
| harmony.key | 0.465 |
| harmony.chord | 27.017 |
| harmony.changeRate | 0.137 |
| harmony.intervals | 0.683 |
| harmony.consonance | 0.263 |
| harmony.tension | 0.980 |
| harmony total | 72.807 |

Chord scores are duration-weighted across the authored pitch sets. The 100 ms decision stream includes startup and chord change lag. Bass agreement compares the estimated octave as well as pitch class. Dyad and tension probes use generated partials. The per-clip JSON records chord substitutions, missing bass estimates and key error classes. [Chord evaluation vocabulary](https://mir-eval.readthedocs.io/latest/api/chord.html)

Coverage measures how often a chord is shown in annotated passages. Accuracy when shown measures agreement on those readings.

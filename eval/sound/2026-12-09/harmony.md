# SeeSound harmony evaluation · 2026-12-09
48000 Hz mono. The detuned inversion probes supply the authored tuning offset to isolate harmonic inference.
| Condition | Maj/min WCSR | Sevenths WCSR | Full vocabulary WCSR | Inversion agreement | Bass agreement | Dyad intervals | Consonance ordering | Tension ordering | Change-rate relative error | MIREX key | Mode sign |
|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|
| Clean | 0.820 | 0.807 | 0.815 | 0.815 | 0.838 | 1.000 | 1.000 | 1.000 | 0.091 | 1.000 | 1.000 |
| 20 dB SNR | 0.820 | 0.808 | 0.816 | 0.815 | 0.837 | 1.000 | 1.000 | 1.000 | 0.091 | 1.000 | 1.000 |
| 10 dB SNR | 0.818 | 0.807 | 0.815 | 0.812 | 0.833 | 1.000 | 1.000 | 1.000 | 0.091 | 1.000 | 1.000 |
| 5 dB SNR | 0.815 | 0.804 | 0.811 | 0.706 | 0.718 | 1.000 | 0.800 | 1.000 | 0.091 | 1.000 | 1.000 |
| RT60 0.6 s | 0.752 | 0.689 | 0.709 | 0.699 | 0.828 | 1.000 | 1.000 | 1.000 | 0.091 | 1.000 | 1.000 |
| RT60 1.5 s | 0.718 | 0.674 | 0.693 | 0.673 | 0.812 | 1.000 | 1.000 | 1.000 | 0.091 | 1.000 | 1.000 |
| RT60 3 s | 0.774 | 0.738 | 0.754 | 0.724 | 0.794 | 1.000 | 1.000 | 1.000 | 0.091 | 1.000 | 1.000 |
| -30 dB gain | 0.820 | 0.807 | 0.815 | 0.815 | 0.838 | 1.000 | 1.000 | 1.000 | 0.091 | 1.000 | 1.000 |
| -50 dB gain | 0.820 | 0.807 | 0.815 | 0.815 | 0.838 | 1.000 | 1.000 | 1.000 | 0.091 | 1.000 | 1.000 |
| Clipping | 0.822 | 0.810 | 0.818 | 0.814 | 0.840 | 1.000 | 0.933 | 1.000 | 0.091 | 1.000 | 1.000 |
| Phone mic | 0.818 | 0.805 | 0.813 | 0.813 | 0.834 | 1.000 | 1.000 | 1.000 | 0.091 | 1.000 | 1.000 |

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

Live profile: krumhansl-schmuckler. Key clarity requires expert ratings. Key scoring uses exact key, dominant, relative and parallel credits. [MIREX key scoring](https://mir-eval.readthedocs.io/latest/api/key.html)

## Cost
| Operation | µs per 1024-sample capture hop |
|---|---:|
| harmony spectrum | 251.435 |
| harmony chroma | 8.309 |
| pitch.bass | 0.349 |
| harmony.key | 3.348 |
| harmony.chord | 45.569 |
| harmony.changeRate | 2.401 |
| harmony.intervals | 8.392 |
| harmony.consonance | 2.513 |
| harmony.tension | 6.380 |
| harmony total | 372.060 |

Chord scores are duration-weighted across the authored pitch sets. The 100 ms decision stream includes startup and chord change lag. Bass agreement compares the estimated octave as well as pitch class. Dyad and tension probes use generated partials. The per-clip JSON records chord substitutions, missing bass estimates and key error classes. [Chord evaluation vocabulary](https://mir-eval.readthedocs.io/latest/api/chord.html)

The corpus contains generated tones and original score progressions. GuitarSet, GiantSteps and expert-rating validation remain pending.

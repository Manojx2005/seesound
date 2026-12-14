# Chord prediction evaluation · 2026-12-14

Billboard, POP909, MPB and RWC-Pop supplied 2011 training songs and 223 held-out songs for 17,881 next-chord decisions. Short Hindi excerpts and tracks without usable keys are excluded.
The split sorts deduplicated song identities by SHA-256 and holds out the first 10%, rounded to whole songs. Corpus counts for this report use the training split. The shipped model uses all eligible songs.

| Predictor | Top-1 | Top-3 |
| --- | ---: | ---: |
| Theory only | 31.99% | 63.31% |
| Corpus only | 47.62% | 75.96% |
| Combined | 62.65% | 84.19% |
| Repeats + theory | 60.96% | 79.92% |

Corpus minus theory was +15.63 pp for top-1 and +12.66 pp for top-3. Combined minus corpus was +15.03 pp and +8.23 pp, respectively.

Compared with repeats + theory, adding the corpus corrected 597 top-1 decisions and made 296 previously correct top-1 decisions wrong.

Decisions use reduced annotation changes. POP909 and MPB supply keys, Billboard mode comes from tonic chords, and RWC keys are estimated from duration-weighted triads. Unknown chords and key changes end the current context. Missing predictions count as misses. The combined predictor ranks the song’s earlier repeats, corpus candidates and theory in that order. Recognised-song lookup is disabled for the holdout. Theory starts with the existing functional guess, then adds other triads of the target function and primary chords when available.

These are results on annotated changes from the four training collections. Live chord and key detection errors, recognition accuracy and other repertoires are outside this evaluation.

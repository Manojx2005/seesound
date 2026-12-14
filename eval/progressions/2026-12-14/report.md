# Chord prediction evaluation · 2026-12-14

Billboard, POP909, MPB and four ChoCo partitions supplied 2422 training songs and 269 held-out songs for 21,409 next-chord decisions. Short Hindi excerpts and tracks without usable keys are excluded.
The split sorts deduplicated song identities by SHA-256 and holds out the first 10%, rounded to whole songs. Corpus counts for this report use the training split. The shipped model uses all eligible songs.

| Predictor | Top-1 | Top-3 |
| --- | ---: | ---: |
| Theory only | 32.09% | 62.63% |
| Corpus only | 45.62% | 73.94% |
| Combined | 63.85% | 84.30% |
| Repeats + theory | 62.31% | 80.28% |

Corpus minus theory was +13.52 pp for top-1 and +11.31 pp for top-3. Combined minus corpus was +18.24 pp and +10.36 pp, respectively.

Compared with repeats + theory, adding the corpus corrected 677 top-1 decisions and made 347 previously correct top-1 decisions wrong.

Decisions use reduced annotation changes. POP909 and MPB supply keys, Billboard mode comes from tonic chords, and ChoCo keys are estimated from duration-weighted triads. Unknown chords and key changes end the current context. Missing predictions count as misses. The combined predictor ranks the song’s earlier repeats, corpus candidates and theory in that order. Recognised-song lookup is disabled for the holdout. Theory starts with the existing functional guess, then adds other triads of the target function and primary chords when available.

These are results on annotated changes from the combined training collections. Live chord and key detection errors, recognition accuracy and other repertoires are outside this evaluation.

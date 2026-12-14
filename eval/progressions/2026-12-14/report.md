# Chord prediction evaluation · 2026-12-14

McGill Billboard v2.0 supplied 661 training songs and 73 held-out songs for 6,536 next-chord decisions.
The split sorts deduplicated song identities by SHA-256 and holds out the first 10%, rounded to whole songs. Corpus counts for this report use the training split. The shipped model uses all eligible songs.

| Predictor | Top-1 | Top-3 |
| --- | ---: | ---: |
| Theory only | 30.55% | 60.73% |
| Corpus only | 52.28% | 73.75% |
| Combined | 73.88% | 87.93% |
| Repeats + theory | 72.49% | 85.16% |

Corpus minus theory was +21.73 pp for top-1 and +13.02 pp for top-3. Combined minus corpus was +21.60 pp and +14.18 pp, respectively.

Compared with repeats + theory, adding the corpus corrected 175 top-1 decisions and made 84 previously correct top-1 decisions wrong.

Decisions use annotated triad changes and the annotated tonic, with mode inferred from the tonic chord. Unknown chords and key changes end the current context. Missing predictions count as misses. The combined predictor ranks the song’s earlier repeats, corpus candidates and theory in that order. Recognised-song lookup is disabled for the holdout. Theory starts with the existing functional guess, then adds other triads of the target function and primary chords when available.

These are results on annotated changes from the US Billboard sample. Live chord and key detection errors, recognition accuracy and other repertoires are outside this evaluation.

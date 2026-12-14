# Ambient blind spot and the "unclear" threshold

Run: 2026-12-14, `eval/genre_eval.ipynb` (helpers in `eval/genre_eval.py`), model `MIT/ast-finetuned-audioset-10-10-0.4593`,
first 8 s of each clip, sigmoid per label, family = max over its genres (same rule as `src/genre/scoring.js`).
Test set v1: 100 clips, 10 per family (`data/genre_testset/manifest.csv`). The 60 clips from v0 give exactly the same scores as before.

## 1. Test set growth (60 → 100 clips)

| Family | v0 | v1 | Added |
|---|---|---|---|
| Pop | 5 | 10 | GTZAN pop 00015/35/55/75/95 |
| Classical | 5 | 10 | GTZAN classical 00015/35/55/75/95 |
| Country & Folk | 5 | 10 | GTZAN country 00015/35/55/75/95 |
| World | 5 | 10 | GTZAN reggae 00015/35/55/75/95 (World is still reggae only) |
| Electronic | 5 | 10 | FMA-small: Techno, Drum & Bass/Jungle, Dubstep, Techno/House, IDM |
| Ambient | 5 | 10 | FMA-small/medium: 4 tagged only "Ambient" (no "Ambient Electronic"), 1 "New Age" |
| Vocal & Spiritual | 0 | 10 | FMA-large: 5 gospel (4 vintage gospel quartets + 1 children's choir spiritual); FMA-medium: 5 choral (Tudor Consort, Petits Chanteurs de Montigny) |
| Rock, Hip hop & R&B, Jazz & Blues | 10 | 10 | none needed |

Licences, titles and artists for every FMA clip are in the manifest `license`/`notes` columns. Three gospel clips are
"Orphan Work" and one is "Public Domain Mark" on FMA; treat them as internal test material only.

## 2. Which AudioSet labels feed Ambient

`data/taxonomy.json` maps exactly two AudioSet labels to the Ambient family: **"Ambient music"** and **"New-age music"**.
Neither is the problem on its own: across all 527 labels, "Ambient music" is the 4th best at telling ambient clips
from the other 90 (ROC AUC 0.86) and "New-age music" is close behind (0.81). The problem is scale:

| Label (score on the 10 ambient clips) | Median | Family it feeds |
|---|---|---|
| Electronic music | 0.024 | Electronic |
| Ambient music | 0.0065 | Ambient |
| New-age music | 0.0054 | Ambient |

In the AudioSet ontology "Ambient music" is a child of "Electronic music", and the parent label is far more common in
training, so on an ambient clip the model fires "Electronic music" about 4× higher than "Ambient music". The family rule
takes the max, so Electronic wins: 5 of 10 ambient clips → Electronic, 1 → Classical, 1 → Rock, 1 → Folk, 1 → Pop,
and only 1 → Ambient (Wayne Kinos, via "New-age music"). The New Age clip (Pranavibes) came out as Pop via "Music for children".
Ambient was the top-1 answer for 1 of 100 clips.

Labels that sound related but don't help: adding "Background music" or "Synthesizer" to Ambient lifts Ambient only to 2/10
(they also fire on other music). There is no "Drone" or "Chill-out" genre label in this model.

**What-if (not applied to the app):** multiplying the Ambient family score by 4 before ranking gives Ambient 6/10 top-1,
overall top-1 66% (from 61%), and only 1 non-ambient clip wrongly called Ambient. ×6 gives 7/10 but 4 false Ambients.
This was tuned on the same 10 ambient clips, so check it on new ambient clips (or the live/Japanese test sets) before
changing `src/genre/scoring.js`. A cleaner long-term fix is a per-label calibration (divide each genre score by its
typical level) or using MAEST's Discogs "Ambient" style, which the app already computes.

## 3. A better "unclear" threshold

The app calls the genre unclear when the top genre score is below 0.05 (`DEFAULT_THRESHOLDS.genre` in `src/genre/scoring.js`).
Full sweep: `unclear_threshold_sweep.csv`. 39 of 100 top-1 answers are wrong.

| Rule | Clips "unclear" | Wrong answers caught | Right answers hidden | Accuracy of what's shown |
|---|---|---|---|---|
| score < 0.05 (now) | 18 | 11 | 7 | 66% |
| score < 0.04 | 12 | 10 | 2 | 67% |
| score < 0.03 | 6 | 6 | 0 | 65% |
| top family < 1.5 × runner-up | 21 | 18 | 3 | 73% |
| ratio < 1.5 **or** score < 0.03 | 23 | 20 | 3 | 75% |

The raw score is a weak sign of a wrong answer (ROC AUC 0.63): many right answers score low (median top score on
Classical is 0.075, Ambient 0.068) while wrong ones can score 0.3+. How far the winner is ahead of the runner-up is a
much better sign (AUC 0.80 for the ratio).

**Suggestion:**
- If you keep one number, **lower it from 0.05 to 0.04**: 6 fewer clips marked unclear, 5 more right answers shown, only 1 more wrong one.
- Better: **call it unclear when the top family is less than 1.5× the second family, or the top score is under 0.03.**
  A ratio doesn't depend on the score scale, so it should also hold for the 4-bit GPU model, which scores lower overall.
  Chosen on the first 60 clips, it held on the 40 new ones (caught 9/20 wrong, hid 1/20 right).

Caveats: 100 clips, 10 per family, mostly GTZAN; one clip moves a family by 10 points. Thresholds should be re-checked
on the live-noise and Japanese test sets and on the 4-bit model the app actually runs.

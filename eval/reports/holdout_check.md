# Hold-out check: Ambient ×4 and the "unclear" rule

Run: 2026-12-16, `eval/holdout_check.py`, same model and method as `ambient_and_unclear.md`
(`MIT/ast-finetuned-audioset-10-10-0.4593`, first 8 s, sigmoid per label, family = max over its genres).
Re-running the model on three of the tuned clips gave the same scores as `genre_raw_scores.csv` to 5 decimals,
and the script reproduces the tuned-set numbers in that report (66% → 75% shown accuracy, ×4 gives 66% top-1).

## Verdict

| Rule | Verdict | Why, in one line | 
|---|---|---|
| **Unclear when top family < 1.5 × runner-up, or top score < 0.03** (already in `src/genre/scoring.js`) | **Keep** | On 39 clips it never saw it is still better than the old 0.05 line (50% vs 44% of shown answers right), but the gain is much smaller than on the tuned set (75% vs 66%). |
| **Ambient ×4** (not in the app yet) | **Keep, only together with the unclear rule** | New Ambient top-1 goes from 5/10 to 7/10. It also makes 5 false Ambient calls on non-Ambient clips, but the 0.03 floor hides all 5, so users would see 0 of them. Without the 0.03 floor, 4 of the 5 would be shown. |

## What was added

`data/genre_testset/holdout_manifest.csv` (audio: shared drive `genre_testset/fma_large/`). None of these clips was used to tune either rule.
All are from FMA (`fma_large.zip`, the 30 s clips). They were drawn at random (fixed seed) from tracks whose only FMA genre is the target,
with one track per artist and none of the 10 artists in the tuned Ambient set. Clip choice did not depend on model scores.

| Role | Clips |
|---|---|
| `primary` Ambient (10) | 5 "Ambient": When We Live, MOAN, Doyeq, Nightech, Janneh. 4 "Ambient Electronic": epsilon not, Geotic, Cellar Dweller, Тиаз Ич. 1 "New Age": Ars Sonor |
| `primary` World, not reggae (5) | Latin America (diana ureta, Peru), Africa (Festi 40, Burkina Faso), Turkish (Ehl-i Keyif), Indian (Nimisha Shankar), Javanese gamelan (Gamelan Nyai Saraswati) |
| `extra-world` (4) | The next draw per region, kept as extra World data: Diabetela (Africa), DJ /rupture "Taqasim" (Middle East), Kiran Ahluwalia (India), Etsuko Chida (koto, Japan) |
| `excluded-no-music` (4) | Drawn first but scored under the app's 0.3 "Music" line, so the app says "no music" and neither rule applies. Replaced by the next draw: 3 Ambient (Kakitsubata, Phelios, Fear Konstruktor) and 1 Andean (runa simi). |

Licences are CC (mostly BY-NC, BY-NC-ND or BY-NC-SA). Licence, title, artist and FMA link for each clip are in the manifest. Use them for internal testing only.

The live set is the 20 clips in `data/live_testset/manifest.csv`: 10 `live` clips and the same 10 through `phone-sim`.
It has no Ambient clips (see its README), so for ×4 it only shows false Ambients.

## 1. Unclear rule: lead < 1.5 or score < 0.03 vs the old score < 0.05 (no Ambient boost)

"Shown" means answers the app would show (not unclear). Accuracy of shown = right shown / all shown.

| Clips | Top-1 right | Old: score < 0.05 | New: lead < 1.5 or < 0.03 | Wrong caught (new) | Right hidden (new) |
|---|---|---|---|---|---|
| Tuned 100 (for reference) | 61/100 | 54/82 = **66%** | 58/77 = **75%** | 20/39 | 3/61 |
| New Ambient 10 | 5/10 | 2/5 = 40% | 1/4 = 25% | 2/5 | 4/5 |
| New World 5 | 1/5 | 1/3 = 33% | 1/2 = 50% | 3/4 | 0/1 |
| New World extra 4 | 1/4 | 1/2 = 50% | 1/1 = 100% | 3/3 | 0/1 |
| **New 19** | 7/19 | 4/10 = **40%** | 3/7 = **43%** | 8/12 | 4/7 |
| Live 10 | 6/10 | 3/5 = 60% | 3/5 = 60% | 2/4 | 3/6 |
| Phone-sim 10 | 5/10 | 1/3 = 33% | 2/4 = 50% | 3/5 | 3/5 |
| **Live 20** | 11/20 | 4/8 = **50%** | 5/9 = **56%** | 5/9 | 6/11 |
| **All hold-out 39** | 18/39 | 8/18 = **44%** | 8/16 = **50%** | 13/21 | 10/18 |

- The direction holds: on the 39 hold-out clips the new rule shows the same 8 right answers as the old one and 2 fewer wrong ones.
  It is worse than the old line only on the new Ambient clips (25% vs 40%, which is one clip), so the 15 primary clips alone come out 2/6 = 33% vs 3/8 = 38%.
- The size of the gain does not hold. On the tuned set the rule added 9 points; on the hold-out clips it adds about 6, on 16 to 18 shown answers, so one clip changes it by 6 points.
- Both rules hide about half the right answers on hold-out clips (10 of 18). Most are quiet Ambient, live or phone clips whose top score is under 0.03.
  This is a cost of the 0.03 floor, not of the 1.5 lead. On its own, the lead hides only 3 of 18 right answers and shows 15/27 = 56% right.
  Do not drop the floor, though: it is what hides the false Ambients in section 2.

## 2. Ambient ×4

| Clips | Top-1 right ×1 → ×4 | False Ambient calls ×1 → ×4 | Shown right / shown, with the new unclear rule ×1 → ×4 |
|---|---|---|---|
| Tuned 100 (for reference) | 61 → 66 | 0 → 1 | 58/77 (75%) → 58/75 (77%) |
| **New Ambient 10** | **5 → 7** | n/a | 1/4 → 2/4 |
| New World 5 + extra 4 | 2 → 2 | 0 → 1 (Etsuko Chida, koto) | 2/3 → 2/3 |
| **Live 20** | 11 → 10 | **0 → 4** | 5/9 (56%) → 5/9 (56%) |
| **All hold-out 39** | 18 → 19 | 0 → 5 | 8/16 (50%) → 9/16 (56%) |

- **Gain on new Ambient clips:** 2 more right answers, Janneh (was World) and Ars Sonor (New Age, was Electronic). That is close to the tuned result of +5.
  This draw started from a much higher baseline (5/10 vs 1/10), so there was less to gain. 3 of the 4 Ambient Electronic clips stay Electronic even at ×4,
  because "Electronic music" leads by 3× or more (Тиаз Ич by 36×).
- **Cost:** 5 false Ambient calls: 1 on new World and 4 on live. The 4 live ones are the Dirty Mittens pop clip (live), the folk clip (both live and phone-sim)
  and the electronic clip (phone-sim only). On live, top-1 drops 11 → 10 because the phone-sim electronic clip was right before.
- **Why the cost does not reach users:** all 5 false Ambients have a raw top score under 0.03 (0.003 to 0.014; leads 1.09 to 2.35), so the shipped rule marks them unclear.
  With leads that high, the 1.5 lead alone would let 4 of the 5 through. **×4 is safe only while the 0.03 floor is in the rule.**
- **What users would see:** on the 19 new clips, 1 more right answer (MOAN "Taint": its lead goes from 1.3 to 5.2, so it is no longer hidden) and 1 fewer wrong one
  (Cellar Dweller stops being a confident Electronic). Live is unchanged. 2 of the 3 new Ambient wins are still under 0.03, so the app shows them as unclear.

## Caveats

- Small numbers: 15 primary + 4 extra new clips and 20 live clips (10 distinct songs). One clip moves a row by 5 to 25 points. The verdicts rest on the direction
  being the same on every set and on there being 0 false Ambients shown, not on the exact percentages.
- The new clips are FMA only. World on FMA is mostly field and folk recordings, and the model gets 2 of 9 right (it says Jazz, Folk or Classical).
  That is a World problem the unclear rule can only hide, not fix.
- 3 of the 13 Ambient clips drawn scored under the 0.3 Music line, so the app would say "no music". The model's Ambient labels were the strongest genre on all 3.
  That gate is a separate Ambient blind spot that neither rule touches.
- All numbers are from the full-precision model. The app's 4-bit GPU model scores lower overall, so the 0.03 floor will mark more clips unclear there. Re-check on that model before tuning further.

## Files

- `data/genre_testset/holdout_manifest.csv`: the 23 hold-out clips (column `role`).
- `eval/holdout_check.py`: re-runs the model (`--audio-root`) or only re-scores from the CSVs.
- `eval/reports/holdout_raw_scores.csv` (all 527 labels), `holdout_per_clip.csv`, `holdout_metrics.json`.
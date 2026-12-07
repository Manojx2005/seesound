# Data guide (for the data teammate)

You build the data that tells us whether SeeSound actually works. Concretely, that means:

1. **Test sets** that measure how well the genre model recognises music.
2. **Evaluation reports** that turn those measurements into numbers and charts.
3. **Datasets** the vision model will learn from (instruments and performers).
4. **Colour-mapping data** drawn from synesthesia research.

This guide covers setup, every file you create, how to check your work, and how to hand it in.

---

## Contents

1. [Setup](#1-setup)
2. [What goes where](#2-what-goes-where)
3. [Files to create today](#3-files-to-create-today)
4. [How to test your work](#4-how-to-test-your-work)
5. [Evaluation starter code](#5-evaluation-starter-code)
6. [Handing in work (git)](#6-handing-in-work-git)
7. [Rules](#7-rules)
8. [Later this week](#8-later-this-week)

---

## 1. Setup

### Node (to run the app and the data checker)

```powershell
git clone https://github.com/Manojx2005/seesound.git
cd seesound
npm.cmd install
npm.cmd run dev            # the app, at http://localhost:5173
npm.cmd run validate:data  # checks your CSV files
```

> **Windows:** if `npm` gives a "スクリプトの実行が無効" (scripts are disabled) error, type `npm.cmd` instead of `npm`. Or run `Set-ExecutionPolicy -Scope CurrentUser RemoteSigned` once and reopen the terminal.

Try the app with 3 songs from different genres and note what it says for each. You'll compare those notes with your evaluation later.

### Python (for the evaluation)

You need Python 3.11 or newer. From the repo folder:

```powershell
python -m venv .venv
.venv\Scripts\python.exe -m pip install --upgrade pip
.venv\Scripts\python.exe -m pip install transformers torch librosa soundfile pandas scikit-learn matplotlib jupyter
.venv\Scripts\python.exe -m jupyter notebook
```

Calling `.venv\Scripts\python.exe` directly works even when PowerShell blocks `Activate.ps1`. `.venv/` is git-ignored.

**Setup is done when** the app runs, `npm.cmd run validate:data` prints "All checks passed", and a notebook can `import transformers`.

---

## 2. What goes where

**Audio, video and downloaded datasets never go in git.** Keep them on the team's shared drive. Git holds only the small files that describe them.

| On the shared drive | In git (this repo) |
|---|---|
| `genre_testset/` the audio clips | `data/genre_testset/manifest.csv`, which lists them |
| `concert_videos/` downloaded footage | `data/concert_sources.csv`, links and licences |
| `open_images/` downloaded images | `data/instrument_classes.md`, plus scripts that download them |
| big model outputs | `eval/reports/` small CSVs, PNGs and markdown reports |

`.gitignore` blocks common audio and video files (`.wav`, `.mp3`, `.mp4`…) as a safety net, but still check `git status` before every commit.

Folder layout once today's work is done:

```
data/
├── README.md                   ← this guide
├── taxonomy.json               ← our 10 genre families (generated, don't edit by hand)
├── genre_map.csv               ← you: source genre → our genre + family
├── genre_testset/
│   ├── README.md               ← column explanations
│   └── manifest.csv            ← you: one row per test clip
├── instrument_classes.md       ← you: classes for the vision model
└── concert_sources.csv         ← you: usable concert videos
eval/
├── genre_eval.ipynb            ← you: the evaluation notebook
└── reports/
    ├── 2026-12-07-genre-baseline.md
    ├── 2026-12-07-confusion-matrix.png
    └── 2026-12-07-genre-results.csv
```

The three CSV files already exist with just their header row. Add rows below the header and don't change the header.

---

## 3. Files to create today

Work through them in this order. Each section says exactly what "done" means.

### 3.1 `data/genre_map.csv` (about 20 min)

Our app uses **AudioSet genre names** grouped into **families**. Datasets like GTZAN use their own names, so this file translates between them. The allowed values are in `data/taxonomy.json`. Copy names from there exactly, including capitals: `Rock music`, not `rock`.

| Column | Example | Rule |
|---|---|---|
| `source` | `GTZAN` | Dataset name |
| `source_genre` | `metal` | The genre name exactly as the dataset spells it |
| `true_genre` | `Heavy metal` | An AudioSet genre from `taxonomy.json` |
| `true_family` | `rock` | That genre's family `id` from `taxonomy.json` |

The 10 GTZAN genres map to: blues → `Blues`/`jazz`, classical → `Classical music`/`classical`, country → `Country`/`folk`, disco → `Disco`/`urban`, hiphop → `Hip hop music`/`urban`, jazz → `Jazz`/`jazz`, metal → `Heavy metal`/`rock`, pop → `Pop music`/`pop`, reggae → `Reggae`/`world`, rock → `Rock music`/`rock`. Add rows for any FMA genres you use too.

**Done when** every source genre you use has one row and `validate:data` shows no errors for this file.

### 3.2 `data/genre_testset/manifest.csv` (about 2.5 h)

This is the main deliverable for today: the list of test clips with their correct answers.

1. Download GTZAN (on Hugging Face as `marsyas/gtzan`) and FMA-small (Creative Commons) to the shared drive.
2. Pick **5 clips per GTZAN genre**, plus **5 Electronic** and **5 Ambient** clips from FMA-small. Choose clearly typical clips, not borderline ones.
3. Add one row per clip. Column rules are in [`genre_testset/README.md`](genre_testset/README.md).

Example row:

```csv
clip_id,file,source,license,true_genre,true_family,duration_s,notes
gtzan-jazz-00012,gtzan/jazz/jazz.00012.wav,GTZAN,research-only,Jazz,jazz,30.0,
```

If a value contains a comma, wrap it in double quotes: `"live, crowd noise"`. Editing in Excel works: save as **CSV UTF-8**.

**Done when** there are at least 60 clips across 8 or more families with 5 or more per family, and `validate:data` reports no errors and no coverage warnings.

### 3.3 Baseline evaluation: `eval/genre_eval.ipynb` and reports (about 2 h)

Run the same model the app uses on every clip and measure how often it's right. Start from the [starter code](#5-evaluation-starter-code) below. It reads your manifest, runs the model on the first 8 seconds of each clip (as the app does), and scores each family as its strongest genre (also as the app does).

Save three files in `eval/reports/`, starting each name with today's date:

| File | Contents |
|---|---|
| `…-genre-results.csv` | One row per clip: clip_id, true_family, pred_family, top3, top1_score, correct_top1, correct_top3 |
| `…-confusion-matrix.png` | True family against predicted family |
| `…-genre-baseline.md` | The report (template below) |

Report template (`…-genre-baseline.md`):

```markdown
# Genre baseline — 2026-12-07
Model: MIT/ast-finetuned-audioset-10-10-0.4593 · first 8 s · family = max of its genres
Clips: 60 across 10 families (manifest commit: <git hash>)

| Metric | Value |
|---|---|
| Top-1 family accuracy | 0.00 |
| Top-3 family accuracy | 0.00 |

## Most confused pairs
1. true X → predicted Y (n clips)

## Per-family accuracy
(table)

## Surprises and next steps
- …
```

**Done when** all three files exist and the numbers in the report match the CSV.

### 3.4 `data/instrument_classes.md` (about 1 h)

Choose the 10–12 instrument classes the vision model will learn to detect. Use this table:

```markdown
| Class | Open Images V7 name | Approx. boxes | AudioSet label | Notes |
|---|---|---|---|---|
| guitar | Guitar | ~ | Guitar | includes electric + acoustic |
| drum kit | Drum | ~ | Drum kit | |
| ... | | | | |
```

Look up class names and counts in the Open Images V7 class list. Match each one to an AudioSet label in `tests/fixtures/audioset-labels.json` (the instrument labels are in the range "Musical instrument" to "Singing bowl").

**Done when** the table has 10–12 rows and the ML lead has reviewed it.

### 3.5 `data/concert_sources.csv` (about 45 min)

List 10 concert videos we're allowed to use, varied from solo acts to full bands and from dark to bright stages.

| Column | Example |
|---|---|
| `url` | `https://www.youtube.com/watch?v=…` (or `own-recording`) |
| `license` | `CC-BY-4.0` |
| `length` | `4:12` |
| `instruments` | `"vocals, guitar, drums"` (quote it: it has commas) |
| `lighting` | `dark` / `mixed` / `bright` |

Only use videos with a clear licence, such as Creative Commons on YouTube or Vimeo, or our own recordings.

**Done when** there are 10 rows and `validate:data` shows no errors.

### 3.6 5-line summary for the sync (about 15 min)

Post this in team chat before the end-of-day sync: top-1 and top-3 accuracy, the 3 most confused genre pairs, and one surprise.

---

## 4. How to test your work

### Check the data files: `npm.cmd run validate:data`

Run this after every editing session and **always before committing**. It checks all three CSV files against `taxonomy.json`:

```
■ data/genre_testset/manifest.csv
  ✗ line 14: true_genre "rock" is not a genre in data/taxonomy.json (check spelling and capitals)
  ✗ line 22: "Techno" belongs to family "electronic", not "rock"
  ! family "ambient" has 3 clips; aim for at least 5
  ✓ no errors
```

- **✗ errors** must be fixed: wrong names, wrong families, duplicate IDs, empty licences, bad durations, wrong column counts.
- **! warnings** are targets not yet met, such as too few clips or clips shorter than 8 s. Clear them before calling the work done.
- The command exits with an error code when anything is wrong, so it can run in CI later.

### Check the evaluation

Before trusting the numbers:

1. **Row count:** the results CSV has exactly one row per manifest row.
2. **Spot-check 3 clips:** play them in the app (`npm.cmd run dev` → *Analyse an audio file*). The app's family should usually match your notebook's `pred_family`. Small score differences are normal: the app uses an 8-bit copy of the model, while Python uses full precision.
3. **Sanity check:** with 10 families, random guessing gets about 10% top-1. The model should be well above that. If it isn't, check that the audio loads at 16 kHz and that the family mapping is right.
4. **Re-runnable:** restart the notebook and run all cells. It should give the same numbers.

### Make sure you didn't break anything

```powershell
npm.cmd test     # all tests should pass
git status       # no .wav/.mp3/.mp4 files should be listed
```

---

## 5. Evaluation starter code

Paste this into `eval/genre_eval.ipynb` and change `AUDIO_ROOT` to the shared-drive folder that holds the clips. It's a starting point; improve it as you like.

```python
import json
from datetime import date
from pathlib import Path

import librosa
import matplotlib.pyplot as plt
import pandas as pd
import torch
from sklearn.metrics import ConfusionMatrixDisplay
from transformers import ASTFeatureExtractor, ASTForAudioClassification

AUDIO_ROOT = Path(r"G:\Shared drives\seesound\genre_testset")   # ← change me
REPO = Path("..")
MODEL_ID = "MIT/ast-finetuned-audioset-10-10-0.4593"
SAMPLE_RATE = 16_000
WINDOW_SECONDS = 8.0   # same as the app

taxonomy = json.loads((REPO / "data/taxonomy.json").read_text(encoding="utf-8"))
family_ids = [f["id"] for f in taxonomy["families"]]
family_of_genre = {g: f["id"] for f in taxonomy["families"] for g in f["genres"]}

extractor = ASTFeatureExtractor.from_pretrained(MODEL_ID)
model = ASTForAudioClassification.from_pretrained(MODEL_ID).eval()
id2label = model.config.id2label


def family_scores(path: Path) -> dict[str, float]:
    """Sigmoid score per family = the max over that family's genres (same as the app)."""
    audio, _ = librosa.load(path, sr=SAMPLE_RATE, mono=True, duration=WINDOW_SECONDS)
    inputs = extractor(audio, sampling_rate=SAMPLE_RATE, return_tensors="pt")
    with torch.no_grad():
        probs = torch.sigmoid(model(**inputs).logits[0])
    scores = dict.fromkeys(family_ids, 0.0)
    for index, prob in enumerate(probs.tolist()):
        family = family_of_genre.get(id2label[index])
        if family:
            scores[family] = max(scores[family], prob)
    return scores


manifest = pd.read_csv(REPO / "data/genre_testset/manifest.csv")
rows = []
for clip in manifest.itertuples():
    scores = family_scores(AUDIO_ROOT / clip.file)
    ranked = sorted(scores, key=scores.get, reverse=True)
    rows.append({
        "clip_id": clip.clip_id,
        "true_family": clip.true_family,
        "pred_family": ranked[0],
        "top3": "|".join(ranked[:3]),
        "top1_score": round(scores[ranked[0]], 4),
        "correct_top1": ranked[0] == clip.true_family,
        "correct_top3": clip.true_family in ranked[:3],
    })

results = pd.DataFrame(rows)
print(f"clips: {len(results)}  top-1: {results.correct_top1.mean():.2%}  top-3: {results.correct_top3.mean():.2%}")
print(results.groupby("true_family").correct_top1.mean().sort_values())

today = date.today().isoformat()
out = REPO / "eval/reports"
out.mkdir(parents=True, exist_ok=True)
results.to_csv(out / f"{today}-genre-results.csv", index=False)

fig, ax = plt.subplots(figsize=(9, 8))
ConfusionMatrixDisplay.from_predictions(results.true_family, results.pred_family, ax=ax, xticks_rotation=45, colorbar=False)
ax.set_title(f"Genre family confusion — {today}")
fig.tight_layout()
fig.savefig(out / f"{today}-confusion-matrix.png", dpi=150)
```

The first run downloads the model (about 350 MB, full precision). If MP3s fail to load, install ffmpeg, or convert the clips to WAV.

---

## 6. Handing in work (git)

```powershell
git checkout -b data/genre-testset-v0     # one branch per piece of work
# ...edit files...
npm.cmd run validate:data                 # must pass
git status                                # no audio or video files!
git add data/ eval/
git commit -m "data: add genre test set v0 (60 clips, 10 families)"
git push -u origin data/genre-testset-v0
```

Then open a pull request on GitHub and ask the ML lead to review it.

- **Commit messages:** start with `data:` for datasets and manifests, `test:` for evaluation code, `docs:` for reports and guides.
- **Small commits:** for example, one for the genre map, one for the manifest, one for the evaluation.
- **Never commit** audio, video, model weights, `.venv/`, or anything with personal data.

---

## 7. Rules

- **Licences:** record a licence for every clip and video. GTZAN and YouTube clips are for internal testing only and can't be published or shared outside the team.
- **People:** don't record or interview anyone without their consent. Survey answers stay anonymous, so store an ID number, never a name or email.
- **Taxonomy:** don't edit `taxonomy.json` by hand. Family changes are made in `src/genre/taxonomy.js` (ask the ML lead), and then `npm.cmd run export:taxonomy` regenerates the file.
- **Stuck for more than 30 minutes?** Post in team chat with what you tried.

---

## 8. Later this week

| Day | Task | Files |
|---|---|---|
| Tue | **Japanese test set** (priority). See [8.1](#81-japanese-test-set) | `data/japanese_testset/manifest.csv`, `eval/reports/…-japanese.md` |
| Tue | Live-noise test set: 10 clips from real gigs on a phone mic; re-run the evaluation and compare. Include 5 recorded **quietly** (far from the speaker, or an external mic at low gain) | `data/live_testset/manifest.csv`, new report |
| Wed | Labelling: set up Label Studio or CVAT, write a labelling guide, label the first 100 concert frames | `data/labeling_guide.md`, exported labels on the drive |
| Thu | Open Images download script (FiftyOne) for the chosen classes, converted to YOLO format with train/val/test splits | `scripts/download_open_images.py`, `data/dataset_card.md` |
| Fri | Colour data: note-to-colour scales (Scriabin, Rimsky-Korsakov, Newton) as data; draft the survey with the UI/UX teammate | `data/mapping.json`, `data/survey_draft.md` |

### 8.1 Japanese test set

The app now says whether music sounds **Japanese**, and which style: J-pop, anime song, idol pop, J-rock, city pop, Vocaloid, enka, traditional (hōgaku) or taiko. This uses a second model, CLAP, which compares the audio with written descriptions of each style. The descriptions are in `src/style/styles.js`. **Nobody has measured this on real Japanese music yet**, so that's your job.

1. Collect **40 Japanese clips**, about 5 per style, plus **40 non-Japanese clips** that could be confused with them: K-pop, C-pop, Western pop and rock, other East Asian traditional music. Record each clip's source and licence as usual.
2. Create `data/japanese_testset/manifest.csv` with the columns
   `clip_id,file,source,license,is_japanese,jp_style,duration_s,notes`.
   Use `is_japanese` = `yes`/`no`. Use `jp_style` = a style `id` from `src/style/styles.js` (`jpop`, `anime`, `idol`, `jrock`, `citypop`, `vocaloid`, `enka`, `hogaku`, `taiko`), or leave it empty for non-Japanese clips.
3. Measure them. The easiest way is to play each clip in the app and note the **"Is it Japanese?"** percentage and the top style. (A Python version can come later.)
4. Report: how often it's right about Japanese vs not, which styles it confuses, and which non-Japanese music it wrongly calls Japanese.

If a style is often wrong, suggest better wording for its description, for example adding instruments or tempo. The ML lead then runs `npm run build:styles` to regenerate the text embeddings and re-tests.

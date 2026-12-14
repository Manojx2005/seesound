# Prototype run and Python setup

## 1. Run the prototype (on your computer, Chrome or Edge)

```bash
cd seesound
npm install
npm run dev        # open http://localhost:5173
```

Checked on 2026-12-14 in a Linux sandbox with Node 22: `npm install` added 140 packages with 0 vulnerabilities,
`npm run dev` started Vite 8.4.1 and served the page (HTTP 200), and `npm test` passed 272 of 272 tests.
The first launch in the browser downloads the models from Hugging Face (about 51–91 MB, plus later models).

## 2. Play 3 songs from different genres

Use "Analyse an audio file" or play through the mic. Wait at least 15 s per song so MAEST's detailed styles appear.

| # | Song (artist – title) | True genre | Headline genre / family | Top styles (MAEST) | Music-or-not, key/chords, notes |
|---|---|---|---|---|---|
| 1 | ? | ? | Classical | Contemporary · Modern | |
| 2 | ? | ? | Classical | Contemporary · Modern | |
| 3 | ? | ? | Hip Hop | DJ Battle Tool · Punk | |

Reported by As1m0v on 2026-12-14. Song names and true genres still to be added.

## 3. Python 3.11+ environment

macOS / Linux:

```bash
python3 -m venv .venv
source .venv/bin/activate
pip install -r eval/requirements.txt
```

Windows (PowerShell):

```powershell
py -3.11 -m venv .venv
.venv\Scripts\Activate.ps1
pip install -r eval\requirements.txt
```

Then check it: `jupyter nbconvert --to notebook --execute eval/env_check.ipynb --stdout | findstr /C:"pipeline ok"`
(use `grep` instead of `findstr` on macOS/Linux), or open `eval/env_check.ipynb` in Jupyter and run the cell.

Checked on 2026-12-14 in the sandbox: Python 3.13, transformers 5.27.1, torch 2.15.0, librosa 1.0.1,
soundfile 0.14.0, pandas 3.1.2, scikit-learn 1.10.0, matplotlib 3.11.2, jupyter 1.1.1.
The notebook ran and printed `pipeline ok` after `from transformers import pipeline`.

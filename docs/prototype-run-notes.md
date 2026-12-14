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

Reported by As1m0v on 2026-12-14. Song names and true genres weren't recorded at the time.

### Reproduction run (2026-12-14, by Claude)

Because the original 3 songs weren't written down, 3 known songs of different genres from the genre test set
(`/mnt/project-files/genre_testset_audio/gtzan/`, artist and title from Sturm's GTZAN index) were run through
the same models and code the app uses: the AudioSet model (AST) on the first 8 s, as in the baseline eval, and
MAEST through the app's own `maestFeatures` and `summarizeMaest` on the clip's 30 s. These are not the songs played above.

| # | Song (artist – title) | True genre | Quick model (AST): family, top genre | Detailed (MAEST): top Discogs genres | Top styles (MAEST) |
|---|---|---|---|---|---|
| 1 | Wolfgang Amadeus Mozart – Symphony No. 40 in G minor, K. 550, Finale (GTZAN classical.00025) | Classical | Classical ✓ (Classical music, 0.05) | Stage & Screen 0.27, Classical 0.24 | Soundtrack, Romantic, Classical, Baroque, Modern |
| 2 | Beastie Boys – Intergalactic (GTZAN hiphop.00025) | Hip hop | Electronic ✗ (Electronic music, 0.04); Hip hop & R&B only 3rd | Hip Hop 0.22, Electronic 0.13 | Bass Music, Hardcore Hip-Hop, Conscious, Horrorcore, Hip-House |
| 3 | Led Zeppelin – Ten Years Gone (GTZAN rock.00045) | Rock | Rock ✓ (Rock music, 0.03) | Rock 0.34, Folk, World, & Country 0.22 | Psychedelic Rock, Folk Rock, Acid Rock, Stoner Rock, Prog Rock |

What it shows: MAEST gets all 3 genres right (Classical is a close second to Stage & Screen). The quick model
calls Intergalactic Electronic, which matches the Pop/Hip hop/Electronic confusion in the baseline eval. All
quick-model scores are below the app's 0.05 "unclear" line except Mozart, so the headline mostly comes from MAEST.
As in your own run, classical comes out with "Modern" among its styles.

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

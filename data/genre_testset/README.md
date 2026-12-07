# Genre test set

The clips used to measure how accurate the genre model is. **The audio files live on the team's shared drive, never in git.** This folder holds only the manifest.

## manifest.csv columns

| Column | Example | Meaning |
|---|---|---|
| `clip_id` | `gtzan-jazz-00012` | Unique id: `<source>-<genre>-<number>` |
| `file` | `gtzan/jazz/jazz.00012.wav` | Path relative to the shared drive's `genre_testset/` folder |
| `source` | `GTZAN` | Where the clip came from: `GTZAN`, `FMA-small`, `own-recording`… |
| `license` | `research-only` | The clip's licence, e.g. `CC-BY-4.0`. GTZAN clips are `research-only` |
| `true_genre` | `Jazz` | The correct genre, using an AudioSet label from `data/taxonomy.json` |
| `true_family` | `jazz` | The family id from `data/taxonomy.json`, e.g. `jazz`, `rock`, `electronic` |
| `duration_s` | `30.0` | Length in seconds |
| `notes` | `live, crowd noise` | Anything unusual: live recording, noise, mixed genres |

Target for day 1: at least 60 clips across 8 or more families, 5 or more per family.
Map source genres to our families in `data/genre_map.csv`.

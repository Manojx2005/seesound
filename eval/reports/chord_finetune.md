# Fine-tuning the chord model on open data (22 December 2026)

**Result: better live, not better on opened files, so v6 stays in the app.** The candidate is kept outside the repository.

## Final test

One run, after the model was chosen, on recordings and songs that were in neither training nor tuning. The score is the
share of labelled time with the right major, minor or diminished chord on screen. Differences are in percentage points
with a 95 % interval (paired bootstrap over songs).

| Music | Recordings | Sound | Mode | v6 | Candidate | Difference |
|---|---:|---|---|---:|---:|---|
| Real guitar (GuitarSet) | 60 | Clean | Live | 64.2% | 67.1% | +2.9 (1.7 to 4.2) |
| Real guitar (GuitarSet) | 60 | Clean | File | 71.5% | 73.6% | +2.1 (0.4 to 4.1) |
| Real guitar (GuitarSet) | 60 | Cheap phone | Live | 62.2% | 63.8% | +1.5 (0.6 to 2.5) |
| Real guitar (GuitarSet) | 60 | Cheap phone | File | 71.4% | 72.2% | +0.8 (-0.5 to 2.0) |
| Real voice and piano (Winterreise) | 16 | Clean | Live | 63.1% | 64.0% | +0.9 (-0.3 to 2.2) |
| Real voice and piano (Winterreise) | 16 | Clean | File | 76.2% | 74.8% | -1.4 (-2.7 to -0.2) |
| Real voice and piano (Winterreise) | 16 | Cheap phone | Live | 51.2% | 52.3% | +1.1 (-0.2 to 2.4) |
| Real voice and piano (Winterreise) | 16 | Cheap phone | File | 66.5% | 66.4% | -0.1 (-2.8 to 2.2) |
| Rendered chart songs | 390 | Clean | Live | 82.6% | 84.6% | +2.0 (1.8 to 2.2) |
| Rendered chart songs | 390 | Clean | File | 92.3% | 92.0% | -0.3 (-0.5 to -0.1) |
| Rendered chart songs | 390 | Cheap phone | Live | 84.2% | 86.0% | +1.8 (1.6 to 2.1) |
| Rendered chart songs | 390 | Cheap phone | File | 92.6% | 92.0% | -0.6 (-0.8 to -0.4) |
| Held chords (generated) | 6 | Clean | Live | 78.1% | 89.2% | +11.1 (8.9 to 13.5) |
| Held chords (generated) | 6 | Clean | File | 88.6% | 94.8% | +6.2 (4.0 to 8.4) |
| Held chords (generated) | 6 | Cheap phone | Live | 79.5% | 87.2% | +7.8 (7.1 to 8.5) |
| Held chords (generated) | 6 | Cheap phone | File | 88.4% | 94.6% | +6.2 (3.9 to 8.4) |

- **Live listening** improved in every row; the interval is above zero for guitar, rendered songs and held chords, not for Winterreise.
- **Opened files** are mixed: better on clean guitar and held chords, worse on clean Winterreise and on rendered songs.
- **Held chords, one by one** (`held-triads.mjs`): four that v6 reads correctly are now wrong. A clean held E minor is still
  read as E major with pure tones when listening live; its other clean mistakes on E minor are fixed, except very low pure tones, which both models misread.

## Why it does not replace v6

The rule in `scripts/chord-model/README.md` was fixed before training. The candidate breaks three parts of it: opened files
get worse on Winterreise, held chords are newly wrong, and the 27 held-out pop songs no longer exist with the team, so
nothing shows that it still reads full-band pop.

## What was learned: rendered songs alone mislead

On the tuning songs, a model trained only on rendered charts gained 6.2 points on average over rendered songs and held chords, yet
lost 1.4 to 3.6 points on real guitar. Adding real recordings turned that into a gain.

## Data and splits

| Set | Train | Tune | Test | Licence |
|---|---:|---:|---:|---|
| GuitarSet, accompaniment takes | 90 | 30 | 60 | CC BY 4.0 |
| Schubert Winterreise v2.1 | 11 | 5 | 16 | HU33 public domain; SC06 CC BY-NC-ND 3.0, **tested on only** |
| Songs rendered from ChoCo charts | 155 | 33 | 394 | CC BY 4.0 |
| Held chords (generated) | 29 | 5 | 6 | none needed |

GuitarSet is split by player and the other sets by song. The table above counts the recordings that could be scored.
Six models were trained (two on rendered songs only, four with recordings); the choice used the tuning songs only.

## Limits

- GuitarSet players share the same pieces, so its test is of new players, not new music.
- No full-band pop recording is in any set. Rendered songs are a synthesized band.
- "Cheap phone" is a simulation, not a phone.

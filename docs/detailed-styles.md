# Detailed styles: notes for building our own

SeeSound once named detailed styles such as House, Shoegaze or City Pop with **MAEST**, a model by the Music Technology Group in Barcelona. It was removed in December 2026. The plan is to build this part ourselves. This page keeps what we need for that.

## Why it was removed

- `src/maest/features.js` was a port of the authors' code, whose repository is under AGPL-3.0. SeeSound's own code is under MIT.
- The model is for non-commercial use only (CC BY-NC-SA 4.0).
- It added a 92 MB download and took 10 to 15 s per answer on the processor.

## What it did

| | |
|---|---|
| Input | the last 30 s of sound, mono, 16 kHz; first answer after 8 s |
| Output | 400 Discogs styles, each with its own score from 0 to 1 |
| Main genre on Listen | replaced the quick model's (AST) once its top style reached 0.15 |
| Styles list | its five best styles from 0.1 up |
| Background colours | the colour family of each genre |
| Japanese music | J-pop, City Pop and Kayōkyoku scores × 2.5, used when higher than CLAP's |
| Sound details | the reading `style.detail` |

Scores were smoothed over 6 s. Once a song was identified it ran every 15 s instead of every 5 s.

## What is missing without it

The genre now comes from AST alone. On our 100 test clips AST gets the genre family right in 61, and in the first three for 89 ([report](../eval/reports/genre_summary.md)). Of three songs where both were compared, AST took a hip hop song for electronic music and MAEST did not ([notes](prototype-run-notes.md)). MAEST itself was never measured on the 100 clips.

So our own model has to beat **61 of 100**, also through a cheap phone microphone (`src/sound/eval/degrade.js`).

## Where to connect a new one

Commit `87a174f` is the last one with MAEST. Look there for how it was wired:

- `src/model/deep.worker.js`: a worker of its own, loaded after the quick model
- `src/hooks/useGenreListener.js`: when it runs, smoothing, and what is shown
- `src/ui/display.js`: how its answer was combined with AST and CLAP
- `src/maest/styles.js`: our own table from Discogs genres to SeeSound's colour families

**Do not copy or translate `src/maest/features.js`**, nor code from the MAEST repository. Write the sound features from a description, such as the paper, or choose others that suit the new model.

A smaller way to start: a small model on top of the AST and CLAP outputs the app already has, as the instruments do (`src/sound/instrumentModel.js`, `scripts/instrument-model/`). That needs no new download.

Before training, check the licence of every dataset, and never train on the genre test clips or the held-out songs.

## References

- Alonso-Jiménez, Serra and Bogdanov, "Efficient Supervised Training of Audio Transformers for Music Representation Learning", ISMIR 2023: [arXiv:2309.16418](https://arxiv.org/abs/2309.16418)
- Code, AGPL-3.0: [palonso/MAEST](https://github.com/palonso/MAEST)
- The model we used: [discogs-maest-30s-pw-73e-ts](https://huggingface.co/mtg-upf/discogs-maest-30s-pw-73e-ts), as the 8-bit copy `Xenova/discogs-maest-30s-pw-73e-ts`

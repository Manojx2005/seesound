# Instrument classes for the detector

Status: **draft, waiting for ML lead review** (reviewer: ____ , date: ____ )

These are the 12 classes the vision model (YOLO nano, Phase 2) will learn to detect. Each one has an Open Images V7 box class to train from and an AudioSet label, so the instruments the camera sees can be matched to the ones the audio model hears.

## Chosen classes

| # | Class | Open Images V7 name (MID) | Approx. boxes (train / val / test) | AudioSet label | Notes |
|---|---|---|---|---|---|
| 1 | microphone | Microphone (`/m/0hg7b`) | ~27.7k (27,272 / 140 / 317) | Singing | Stands in for "vocalist". The audio side is voice, not an instrument, so match it to `Singing` (and `Male singing` / `Female singing` / `Rapping`). Many boxes are podium or studio mics, not stage. |
| 2 | guitar | Guitar (`/m/0342h`) | ~26.4k (25,896 / 119 / 381) | Guitar | One box class for electric, acoustic and bass. AudioSet splits them (`Electric guitar`, `Acoustic guitar`, `Bass guitar`), so take the highest of the three plus `Guitar`. Telling bass from guitar on camera needs our own concert frames. |
| 3 | drum | Drum (`/m/026t6`) | ~25.3k (24,818 / 121 / 369) | Drum kit | Open Images boxes single drums as well as kits. Also accept `Drum`, `Snare drum`, `Bass drum`, `Cymbal`, `Hi-hat`. |
| 4 | keyboard | Musical keyboard (`/m/057cc`) | ~2.0k (1,771 / 53 / 179) | Keyboard (musical) | Also matches `Synthesizer`, `Electric piano`, `Organ`. Do **not** use `Computer keyboard` (`/m/01m2v`, 4.9k boxes): wrong object. Could merge in Organ (`/m/013y1f`, ~0.5k). |
| 5 | piano | Piano (`/m/05r5c`) | ~1.8k (1,374 / 100 / 313) | Piano | Grand and upright. Visually close to keyboard; if the two get confused a lot, merge them into one "keys" class. |
| 6 | violin | Violin (`/m/07y_7`) | ~3.0k (2,828 / 36 / 101) | Violin, fiddle | Viola has no class of its own and will show up as violin. |
| 7 | cello | Cello (`/m/01xqw`) | ~2.1k (2,004 / 38 / 86) | Cello | Can be confused with double bass, which has no Open Images class. |
| 8 | saxophone | Saxophone (`/m/06ncr`) | ~1.4k (1,208 / 40 / 114) | Saxophone | Also matches `Wind instrument, woodwind instrument`. Common in jazz, funk and ska. |
| 9 | trumpet | Trumpet (`/m/07gql`) | ~1.8k (1,546 / 65 / 172) | Trumpet | Also matches `Brass instrument`. |
| 10 | trombone | Trombone (`/m/07c6l`) | ~1.1k (953 / 30 / 113) | Trombone | Also matches `Brass instrument`. |
| 11 | accordion | Accordion (`/m/0mkg`) | ~1.1k (955 / 24 / 82) | Accordion | Common in folk and street music. |
| 12 | flute | Flute (`/m/0l14j_`) | ~0.4k (362 / 14 / 38) | Flute | Thinnest class: small, thin object, few boxes. Needs extra concert frames, or swap for French horn if it scores badly. |

## Considered and left out

| Open Images V7 name | Approx. boxes | Why left out |
|---|---|---|
| Musical instrument (`/m/04szw`) | ~17.4k | Generic parent class. Useful later as an "other instrument" class or for hard negatives. |
| Computer keyboard (`/m/01m2v`) | ~4.9k | Not a musical instrument. Listed so nobody picks it by mistake for "keyboard". |
| French horn (`/m/0319l`) | ~1.5k | Enough boxes, but rare outside orchestras. First swap-in if flute fails. |
| Organ (Musical Instrument) (`/m/013y1f`) | ~0.5k | Can be merged into keyboard. |
| Harpsichord, Harp, Banjo, Oboe | 0.2k–0.3k each | Too few boxes and rare at the concerts we target. |
| Harmonica, Maraca | 44 and 10 | Far too few boxes, and too small on camera. |

No Open Images class exists for bass guitar, double bass, DJ controller or turntables, synthesizer (separate from keyboard), clarinet, or tabla. If any of these matter, they have to come from our own labelled concert frames.

## How the counts were made

- Class names and MIDs: `oidv7-class-descriptions-boxable.csv` (601 boxable classes).
- Box counts: rows per class in the bounding-box files `oidv6-train-annotations-bbox.csv`, `validation-annotations-bbox.csv` and `test-annotations-bbox.csv` from storage.googleapis.com/openimages, counted on 2026-12-14. V7 added point labels, not new boxes, so these are also the V7 box counts.
- Counts are boxes, not images. Microphone, guitar and drum often have several boxes per image.
- AudioSet labels are from `tests/fixtures/audioset-labels.json`, in the range "Musical instrument" to "Singing bowl", except `Singing`, which sits in the human-sounds part of the list.

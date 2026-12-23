# Notes for Claude

SeeSound shows music as colour. `README.md` is the front page and `docs/guide.md` says what each part does; this file holds what the code does not say.
Keep it current when a decision changes. The repository is public: no private details, keys or local paths here.

## Where things stand (23 December 2026)

Finished, and covered by unit and browser tests:

- The app rebuilt from the design boards: Listen, Explore, Play and Songs, with one main job per screen.
- AR looks that grow from the song alone (`src/ar/vision/`): Bloom (default), Door and World, with a finished flower per song and a garden (`src/garden/`). They must not use detection: the user found that ribbons missed objects and the main subject. Ribbons stay as the fourth choice; their style is in the settings.
- AR camera ribbons: ribbons behind people, a form of light for each melody note (`src/ar/blooms.js`), recording to one video. The band detector runs on the GPU in its own worker (`src/ar/detector.worker.js`); do not move it back to the vision lab's runtime, which cannot run D-FINE there.
- Device music as a source, and playing from one's own score in Play (PDF, photos, MuseScore, MusicXML, MIDI).
- Trained models for chords, key and instruments (`src/sound/harmony/chordModel.json`, `src/harmony/chordKeyWeights.json`, `src/sound/instrumentModel.json`).
- Song posters in twelve styles, each with several compositions picked by the song and changed with Shuffle (`src/poster/styles/`), the voice glider game, posters of whatever is heard (`src/heard/`), and note colours in the header.

In progress, on the branch `feat/score-play-through-capo-chords` (not merged; `main` is without it): play-through marks, capo, chords and strumming for sheet music, and an easier glider. Next steps:

1. The page to play from shows the note (E) on the left and the bar's chord (a drawing and a big C) on the right, and the user finds that they contradict each other. Proposed, not yet agreed: a switch, Notes or Chords. Notes shows the note and only its place; Chords shows the chord's name on the left and its full drawing, to strum; the big name on the right goes in both, and the chord names stay above the staff. Ask before building it. Tried and turned down: the note's place alone without a switch, and the note marked in the chord as it is now (`src/score/ScoreChord.jsx`, `placeNotes` in `src/learn/shapes.js`).
2. "Heard C3" was shown for a guitar while the tile was E4 (string 4, fret 2). Read as written that is C2, below a guitar's lowest string, so it is probably an octave too low (`src/score/follower.js`, `src/score/noteCheck.js`). Not looked into yet.
3. Chords guessed for sheets without printed names (`src/score/barChords.js`) now follow the key around each bar. An odd one remains: D♯ in bar 10 of Tárrega's Capricho árabe.
4. Merge into `main` when the user is happy with the page.

Not done or not known:

- Playing from a score (`src/score/`) is tuned on generated notes only (`eval/score_check.mjs`): try real instruments. The user chose to wait at each note, then asked for playing through to a mark as well (`src/score/playThrough.js`, `eval/score_through.mjs`). A phone turns the room's noise up in pauses: measure with pauses. A capo rewrites the page as it is pressed, and the song keeps its key (the user's choice). The drawing beside the note is the bar's chord (the user tried the note's place there and wanted the chord back), with the note to play marked in it by its letter and colour; the tile says its string and fret in words, as "C4" alone was not understood. People strum the chord that is drawn, so that has to count: once for every strum, and never another chord, nor strings that only ring on (`src/score/strumReader.js` waits for a strike and asks the trained chord model; measure with `eval/score_strum.mjs`, whose guitar rings on as a real one does). Names printed on the page are used before the guess in `src/score/barChords.js`. The notes model is too slow for this (1 to 2 s), so the sound is compared with the notes the score expects.
- Reading pages: PDFs are read from their drawing (`src/score/pdf/`), photos and scans by homr's weights (`src/score/photo/`). homr's code is AGPL: do not copy it. The 100 MB of weights need a host with CORS before photos work on a published site (`VITE_SCORE_MODELS_URL`); the user has not chosen one. Not tried: real photos, phones, PDFs from MuseScore, Finale or Sibelius.
- Never tried on a real phone: recording, sharing, the glider with a real voice, posters through a phone microphone.
- Songs that follow each other without a pause share one poster unless a second one is recognised. After a song from Songs, only another song from Songs is: online identification waits while one plays.
- The AR rule against fans and air conditioners (`MACHINE` in `src/ar/musicDetector.js`) is set on generated hums, not yet on real recordings: run `eval/music_gate.mjs` on the 30 clips in `data/music_gate_testset/manifest.csv` (the audio is not in git). `eval/reports/music_gate.md` is from before the rule. Solo singing and distant music are still often missed.
- The AR band camera's person and instrument limits were not tried on a real stage after the settings fix.
- The AR camera page makes no posters.
- On an Android phone World fell into blocks of 8 by 8 pixels: it seems to keep moving pixels that have left a shader loop. In the looks' shaders, running on after a `break` or `continue` must change nothing (`e2e/ar-vision-gpu.spec.js`). The fix was confirmed there. On a desktop GPU, per pixel, Bloom costs about 0.6 of the ribbons, Door 1.2 and World 1.5. Each look draws as sharply as the device keeps smooth (`src/ar/vision/sharpness.js`): the user found 512 pixels far too coarse. Slowing the processor in Chrome does not slow the GPU: time the GPU too.
- Chord model v6 stays: a fine-tuned candidate is better live but not on opened files (`eval/reports/chord_finetune.md`), and the 27 held-out songs are no longer available.
- Bass guitar in a full band is mostly missed.
- Titles found online and Japanese-style detection are not measured on real Japanese songs.

## What the user wants

- **Design first.** Draw a redesign on the Claude Design canvas (artifact "SeeSound AR — seeing music like a chromesthete"), then build it and match the boards.
- **Calm screens.** No layout jumps or flicker: live values get fixed sizes. Few values at a glance, readable text, detail one press away. Do not squeeze everything into one screen.
- **Little text.** Short, natural Japanese, with type as good as the English. Every string goes in both `src/ui/i18n/en.js` and `ja.js`; Japanese is the default.
- **AR.** Looks must be beautiful first, not a camera filter or loose shapes floating about, and give people a reason to come back. Never blur faces or the picture. It must suit daily life, not only concerts. Colours must be easy to see and tell apart. Ribbons go behind people.
- **Cheap phone microphones.** Detection must work through one. Score every accuracy change under the "Cheap phone mic" condition in `src/sound/eval/degrade.js` as well as clean.
- **Non-commercial.** Data under licences such as CC BY-NC is allowed, with credit in `data/progressions/SOURCES.md`.
- **Private by default.** Sound stays on the device.

## Working rules

- Commit or push only when the user asks. **No Claude attribution** in commits or pull requests: no `Co-Authored-By`, session link or "Generated with" line.
- Ask before downloading a model or dataset; give its name, source and size.
- Audio, video, photos and model files never go into git. The recordings used for training and measuring are not in the repository and are only needed to retrain or measure again.
- Never train on the 27 held-out songs (see `scripts/chord-model/README.md`): they are the test set.

## Commands

- `npm ci`, then `npm run dev` (http://localhost:5173).
- Unit tests, faster as two halves at once: `npx vitest run --shard=1/2 --maxWorkers=5` and `--shard=2/2`.
- Browser tests: `npx playwright install chromium webkit` once, then `npm run e2e:ar`. Do not run other heavy work beside them; they time out. The tests that listen to the microphone (glider, heard-poster) can also fail when run beside each other: run them one at a time (`--workers=1`). They start their own server, which Vite refuses while `npm run dev` runs: stop that first.
- Song lookup by microphone needs a key in `.env.local` (see `.env.example`). Everything else works without one.

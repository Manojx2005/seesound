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

Sheet music in Play, with play-through marks, capo, chords, strumming and an easier glider. Merged on 23 December 2026, before anybody tried it on a real instrument:

- A switch, Notes or Chords (agreed with the user). Notes shows the note and only its place; Chords shows the chord's name and its full drawing, to strum. No big chord name on the right. Turned down before: the note's place alone without a switch, and the note marked in the chord.
- No octave numbers anywhere: the user found "C4" too hard for amateurs. Names are letters with ミ or Mi (`src/score/noteNames.js`).
- A guitar sounds an octave below a plain treble page (`src/score/soundsAs.js`). That was behind "Heard C3" for a right note. Files that say how they sound are not moved (`isExact`).
- Easy chords, the easiest capo, an example that plays (`src/score/example.js`), one bar repeated, instruments heard one by one, and the game Find the note (`src/score/noteGame.js`). All of it is in one menu, to keep the screen calm.
- A band's sheet for one player (`src/score/onePlayer.js`): the tune wherever it goes, with everybody's chords. Asked once when such a score is opened, changed in the menu.
- Practice without a sheet (`src/score/songScore.js`): the chords of a recording, a saved song or what was just heard, as a score with `isSong`. Only strums count there (`mayRepeat`): the notes of a chord add up out of others' overtones through a phone. A piano has its own limits for a strike, for songs only (`PIANO` in `src/score/strumReader.js`): a hammer is far less bright than a pick. Measure with `eval/score_song.mjs`, guitar and piano. No tune is taken from recordings.
- Free sheet music (`src/score/freeSheets.js`, `public/sheets/`): the user found sheets hard to find and dear, and worried about copyright. So only music whose composers' rights have ended, in editions that may be shared, credited in `CREDITS.txt`; no list of well-known songs by name, not even as chords. Read the licence of every piece that is added.
- Drawings for eight instruments (`src/learn/instruments.js`, one row each): the user asked for cello, bass and others beside guitar and piano. Bowed ones have no frets: dashed lines, the finger on the line, string letter and finger in words. `plays: 'line'` means no strumming, no Notes or Chords switch, the tune only, moved by octaves (`src/score/fitInstrument.js`), and roots in a song without a sheet. An unnamed page in the instrument's clef is taken as its own. Low notes are found by their row of overtones (`src/score/lowNote.js`), for these instruments only, so guitar and piano stay as measured. Measure with `eval/score_lines.mjs` and `eval/score_song.mjs`, both also with `phone`: single notes passed long before songs did. Wind instruments would need fingering charts from a source, not from memory.
- Sheets written in the app (`src/score/write/`), asked for by the user: a page of coloured notes over a piano, kept by itself after every change (`src/score/keptScores.js`) and never dropped from the list. Bars follow from the lengths, so nothing is refused for not fitting: a note over a bar line is drawn as tied pieces and practised as one. A phone gets one octave of keys, wide enough for a finger.
- PDFs give the rhythm too (`src/score/pdf/lengths.js`, `timing.js`), and parts are matched by name (`placeParts.js`). Measure with `eval/score_pages.mjs` on a folder of PDFs with the files behind them; no test sheets are in git. A bar is read in several ways and the one that fills it is kept: add a way rather than change one.
- How fast a page opens on a slow phone: `eval/opening.mjs [index.html|ar.html]`, after a build. The chord model, song patterns and music styles come after the first screen, through `src/harmony/listening.js`: import nothing that brings them (`tracker.js`, `chart.js`, `pitchFrames.js`, `corpusData.js`) from a page's own code.
- Memory, asked for by the user, whose browser limits it: `eval/memory.mjs` (Windows, also with `--browser` for Opera GX). The style models (AST and CLAP) take about 550 MB however they are run, and only ending their worker gives it back. So `src/hooks/useGenreListener.js` starts it with a sound, ends it 20 s after, and lets it rest between runs: do not load it with the page again. ONNX Runtime's buffer cache modes, one thread and the processor instead of the graphics card were tried, and save little or nothing. "Save memory" in Settings (`src/hooks/memorySaver.js`, off by default, the user's choice) never loads them: no styles, Japanese styles or instrument names then, and every screen that would wait for one says so.
- Smoothness on a slowed computer: `eval/smoothness.mjs`, with `--flame trace.json` for a flame graph of every thread. The hot sound code (`src/audio/fft.js`, `src/sound/dsp/hpss.js`, `dense` in `src/sound/harmony/chordModel.js`) was made faster with results equal to the last bit, because the limits are tuned on them: keep it so. The ribbons' shader is made in the background, and WebGL starts after the first paint. The worst frames left are at changes of page, where the ribbons are drawn at a new size, and at opening a score.

Next step: let a guitarist try it, live and through a phone. Chords guessed for sheets without printed names (`src/score/barChords.js`) still give an odd D♯ in bar 10 of Tárrega's Capricho árabe.

Not done or not known:

- Never tried on a real phone: the glider with a real voice, posters through a phone microphone. The new AR looks at full resolution, recording and sharing work well on the user's Android phone (22 December). Safari on an iPhone was never tried: its engine passes the browser tests on a computer (`npm run e2e:ar:webkit`), but has no sound there.
- Playing from a score (`src/score/`) is tuned on generated notes (`eval/score_check.mjs`) and on real guitar, GuitarSet's solo takes (`eval/score_guitar_real.mjs`). On the two players kept for the end, 95.5% of right notes were heard and 7.3% of wrong ones passed; through a cheap phone 94.7% and 13.4%. Faultless playing through gets about 91 of 100 there (85 before soft notes were kept, `QUIET_WANTED` in `src/score/playThrough.js`). That was a trade: about 78 of 100 deliberate mistakes are noticed, against 87 before, and through a cheap phone 67 against 76. Those players have been used now: another change needs new recordings. Other real instruments were never tried. The user chose to wait at each note, then asked for playing through to a mark as well (`src/score/playThrough.js`, `eval/score_through.mjs`). A phone turns the room's noise up in pauses: measure with pauses. A capo rewrites the page as it is pressed, and the song keeps its key (the user's choice). The tile says the note's string and fret in words. People strum the chord that is drawn, so that has to count: once for every strum, and never another chord, nor strings that only ring on (`src/score/strumReader.js` waits for a strike and asks the trained chord model; measure with `eval/score_strum.mjs`, whose guitar rings on as a real one does). Names printed on the page are used before the guess in `src/score/barChords.js`. The notes model is too slow for this (1 to 2 s), so the sound is compared with the notes the score expects.
- On generated sound an easy B♭ minor is missed through a phone. For a guitar, measure with `eval/score_guitar.mjs`, which plays an octave down with strings that ring on.
- Taking a recording apart into instruments is not built. The one model with guitar and piano stems (htdemucs_6s, 136 to 258 MB) has no cello stem, and the licence of its weights is unclear.
- Reading pages: PDFs are read from their drawing (`src/score/pdf/`), photos and scans by homr's weights (`src/score/photo/`). homr's code is AGPL: do not copy it. The 100 MB of weights need a host with CORS before photos work on a published site (`VITE_SCORE_MODELS_URL`); the user has not chosen one. Measure scans and simulated photos with `eval/score_photos.mjs` on the same folder. A staff needs white between its lines and no sixth line, or the model makes up music for a table's edge or tablature (`isNoteStaff` in `src/score/photo/pageImage.js`); numbers in tablature on a photo are not read. Not tried: real photos, phones, PDFs from Sibelius. From a large orchestral PDF the chords for one player can be wrong: horns and a bass clarinet are not recognised as transposing. Scores under "Opened before" are kept as they were read: choose the file again after the reader changed.
- Songs that follow each other without a pause share one poster unless a second one is recognised. After a song from Songs, only another song from Songs is: online identification waits while one plays.
- The AR rule against fans and air conditioners (`MACHINE` in `src/ar/musicDetector.js`) is set on generated hums, not yet on real recordings: run `eval/music_gate.mjs` on the 30 clips in `data/music_gate_testset/manifest.csv` (the audio is not in git). `eval/reports/music_gate.md` is from before the rule. Solo singing and distant music are still often missed.
- The AR band camera's person and instrument limits were not tried on a real stage after the settings fix.
- The AR camera page makes no posters.
- On an Android phone World fell into blocks of 8 by 8 pixels: it seems to keep moving pixels that have left a shader loop. In the looks' shaders, running on after a `break` or `continue` must change nothing (`e2e/ar-vision-gpu.spec.js`). The fix was confirmed there. On a desktop GPU, per pixel, Bloom costs about 0.6 of the ribbons, Door 1.2 and World 1.5. Each look draws as sharply as the device keeps smooth (`src/ar/vision/sharpness.js`): the user found 512 pixels far too coarse. Slowing the processor in Chrome does not slow the GPU: time the GPU too.
- Chord model v6 stays after two rounds of fine-tuning (`eval/reports/chord_finetune.md`). The second candidate is 0.3 to 0.7 points better live, also on real pop, but not on opened files, and it lost a held chord. The test songs have been used twice: judging another model needs new ones. The 27 held-out songs are no longer available.
- Bass guitar in a full band is mostly missed.
- The style's colours light the bottom of Listen (`src/genre/blend.js`, `src/visual/StyleGlow.jsx`), which the user chose to keep (26 December 2026): an unsure answer shows its likely families side by side. The right colour is there for 79 of the 100 clips, against 61 for the best guess alone (`eval/genre_blend.mjs`, clean sound only). Mixed into one colour they looked like a family nobody guessed.
- Detailed styles (House, City Pop) are gone with MAEST, whose code is AGPL. The user wants to build our own: start from `docs/detailed-styles.md`, and never copy or translate the old `src/maest/features.js` out of git history.
- Titles found online and Japanese-style detection are not measured on real Japanese songs.

## What the user wants

- **Design first.** Draw a redesign on the Claude Design canvas (artifact "SeeSound AR — seeing music like a chromesthete"), then build it and match the boards.
- **Easy games.** The colour game (`src/colourGame/`) was first drawn with 16 sounds and a field of all colours: too hard, said the user. Seven notes, twelve big colours, one tap each, no wrong answers.
- **Calm screens.** No layout jumps or flicker: live values get fixed sizes. Few values at a glance, readable text, detail one press away. Do not squeeze everything into one screen.
- **Little text.** Short, natural Japanese, with type as good as the English. Every string goes in both `src/ui/i18n/en.js` and `ja.js`; Japanese is the default.
- **AR.** Looks must be beautiful first, not a camera filter or loose shapes floating about, and give people a reason to come back. Never blur faces or the picture. It must suit daily life, not only concerts. Colours must be easy to see and tell apart. Ribbons go behind people.
- **Cheap phone microphones.** Detection must work through one. Score every accuracy change under the "Cheap phone mic" condition in `src/sound/eval/degrade.js` as well as clean.
- **Non-commercial.** Data under licences such as CC BY-NC is allowed, with credit in `data/progressions/SOURCES.md`.
- **MIT for our own code.** The parts with other terms are listed under "Licence" in `docs/guide.md`; add to that list when something from outside comes in.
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

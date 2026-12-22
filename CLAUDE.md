# Notes for Claude

SeeSound shows music as colour. `README.md` says what each part does; this file holds what the code does not say.
Keep it current when a decision changes. The repository is public: no private details, keys or local paths here.

## Where things stand (22 December 2026)

Finished, and covered by unit and browser tests:

- The app rebuilt from the design boards: Listen, Explore, Play and Songs, with one main job per screen.
- AR camera: ribbons behind people, recording to one video.
- Trained models for chords, key and instruments (`src/sound/harmony/chordModel.json`, `src/harmony/chordKeyWeights.json`, `src/sound/instrumentModel.json`).
- Song posters in four styles, the voice glider game, posters of whatever is heard (`src/heard/`), and note colours in the header.

Not done or not known:

- Never tried on a real phone: recording, sharing, the glider with a real voice, posters through a phone microphone.
- Songs that follow each other without a pause share one poster.
- The AR camera page makes no posters.
- Bass guitar in a full band is mostly missed.
- Titles found online and Japanese-style detection are not measured on real Japanese songs.

## What the user wants

- **Design first.** Draw a redesign on the Claude Design canvas (artifact "SeeSound AR — seeing music like a chromesthete"), then build it and match the boards.
- **Calm screens.** No layout jumps or flicker: live values get fixed sizes. Few values at a glance, readable text, detail one press away. Do not squeeze everything into one screen.
- **Little text.** Short, natural Japanese, with type as good as the English. Every string goes in both `src/ui/i18n/en.js` and `ja.js`; Japanese is the default.
- **AR.** Never blur faces or the picture. It must suit daily life, not only concerts. Colours must be easy to see and tell apart. Ribbons go behind people.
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
- Browser tests: `npx playwright install chromium webkit` once, then `npm run e2e:ar`. Do not run other heavy work beside them; they time out.
- Song lookup by microphone needs a key in `.env.local` (see `.env.example`). Everything else works without one.

# SeeSound: the full guide

Every feature, command, setup step and known limit in detail. For a quick look, start with the [README](../README.md).

## Contents

- [What works today](#what-works-today)
- [Quick start](#quick-start)
- [How it works](#how-it-works)
- [Project structure](#project-structure)
- [The shared data formats](#the-shared-data-formats)
- [Roadmap](#roadmap)
- [Team](#team)
- [Contributing](#contributing)
- [Data and privacy rules](#data-and-privacy-rules)
- [Known limits](#known-limits)
- [Licence](#licence)

---

## What works today

- **Live genre detection.** Listens through the microphone with the browser's voice processing turned off, to an audio file you pick, or to **Music on this device**: a computer shares a tab's or the whole system's sound (Chrome or Edge, with audio sharing turned on), while a phone listens to its own speaker through the microphone, because browsers on phones cannot share sound. On iPhone, other apps' music stops when a page opens the microphone. The first result appears about 3 s after you start, and it updates about every second on a GPU.
- **Offline song recognition from your own library (open source).** Add songs, for example a band's setlist before a gig, and SeeSound recognises them from the mic **offline, privately and with no limits**, using open-source landmark fingerprinting (the Shazam method). Songs are fingerprinted and stored only in this browser (IndexedDB). It also knows the position in the song, so lyrics stay in sync. Tested in Chrome: a library song played through the mic at about −60 dBFS was recognised and confirmed in about 15 s. Choose a saved song to open its chords in **Learn**: only the chords are stored, not the recording, so they run in silence with play, pause, speed and loop while you play along.
- **Audio files identified with Chromaprint + AcoustID (open source).** For "Analyse an audio file", SeeSound computes an open-source Chromaprint fingerprint in the browser (WASM) and looks it up in the open AcoustID/MusicBrainz database. That needs a free `ACOUSTID_CLIENT_KEY`. Lyrics follow the file's exact play position.
- **Song identification, album art and synced lyrics (opt-in online fallback).** Switch on "Identify songs online" and SeeSound sends a short mic clip to whichever service the server has a key for: **Shazam** (via the unofficial [apidojo Shazam API on RapidAPI](https://rapidapi.com/apidojo/api/shazam), free Basic plan of about 500 requests a month; 5 s of 44.1 kHz audio) or [AudioTag](https://audiotag.info) (**free for non-commercial use**, 3 hours of audio a month, roughly 1,000 identifications; 12 s of 8 kHz audio). Shazam is used when both keys are set. When the song is found, it shows the title, artist and album art (Apple Music), uses the song's store genre (for example "J-Pop") as the headline, and shows the lyrics ([LRCLIB](https://lrclib.net)). A first hit is only a *possible match* until a second identification about 6 s later names the same song, which guards against false matches on repetitive beats. Shazam reports the position in the song, so its lyrics stay in sync (as do library and AcoustID matches); AudioTag doesn't, so its lyrics are shown untimed.
- **Key, chords and beat as colour.** SeeSound finds the beat (spectral-flux onsets → tempo by autocorrelation, 60–180 BPM) and, for every beat, the chord heard since the previous one (chroma matched against the 24 major and minor triads), plus the overall key. The key comes from the chords heard (`src/harmony/chordKey.js`, a small model fitted on 933 annotated songs; rebuild it with `scripts/chord-key/`), with the pitch profile (Krumhansl–Schmuckler) only until a few chords are known. Each beat flashes the screen in its chord colour and is added to a strip of the last 16 beats. The **root note picks the hue** from SeeSound's own colours (C raspberry, D apricot, E lemon, F green, G ice blue, A lavender, B pink), chosen so that chords in the same song are easy to tell apart, also for colour-blind eyes, and **minor chords are a darker, greyer shade** of the same hue. The palette lives in `src/harmony/colors.js` so it can be swapped once the colour research is done. Everything runs in the browser in plain JavaScript (about 2 % of one CPU core); no extra download.
- **Instruments heard.** The Listen page (press the style name) and the Explore page list up to three instrument families playing now (voice, guitar, bass, drums, piano / keys, synth / organ, strings, brass, sax / woodwind and others). A small trained model (`src/sound/instrumentModel.js`, 26 KB) reads the outputs of the AudioSet and CLAP models the app already runs. On 574 clips from [OpenMIC-2018](https://zenodo.org/records/1432913) (CC BY 4.0) by artists it never trained on, it finds 72% of the instruments marked by listeners and 85% of what it names is right (the fixed rule before it: 34% and 90%); through a simulated cheap phone microphone, 69% and 84%. Bass guitar in a full band is still mostly missed. A family stays through short pauses (at least 4 s), so the list does not flicker. Rebuild it with `scripts/instrument-model/README.md`.
- **Chord detection taught by real songs.** The live chord smoother uses what about 54,000 open chord charts say about chords: McGill Billboard, POP909 and ten CC BY 4.0 ChoCo collections (Wikifonia, iReal Pro, Real Book, Rock Corpus and others), mixed 70 % pop, 20 % lead sheets and folk, 5 % jazz and 5 % classical so jazz does not dominate (`npm run fetch:chord-training`, then `npm run build:chord-prior`; sources in [data/progressions/SOURCES.md](../data/progressions/SOURCES.md)): likely changes (I→V, IV→V, vi→IV) cost less than unlikely jumps, and power and sus chords, which make up only 2–3 % of real charts, need clearer evidence, so a triad whose third is blurred by reverb or a phone mic is still read as major or minor. Tuned on one set of real chord charts and checked on 371 held-out songs ([report](../eval/sound/2026-12-15/songs-test.md)), maj/min accuracy rose from 0.638 to 0.686 on clean audio, 0.612 to 0.676 in a reverberant room and 0.691 to 0.755 through a simulated cheap phone microphone.
- **Readings in plain words.** "All details" on the Explore page says what is heard in words (tension "Low", echo "Short", 20 chord changes a minute) and lists what is heard as Clear, Likely or Possible. Exact values and confidence stay under "All readings". The words and where they change live in `src/components/inspector/plainReadings.js`; *the limits are chosen by hand, not calibrated with listeners.*
- **Live notes in Sound details.** The ten-second note roll shows when notes start and end, with letter names and fixed-do katakana together by default. It also reports pitch height and offers Latin fixed do and movable do. Basic Pitch runs in a browser worker, with spectral estimates available when the model cannot load. Freeze works from every reading of a group; reference clips and expert review are in the review lab.
- **Full-file analysis on localhost.** With the optional Python models installed, Sound details can transcribe solo piano with Transkun or find beats and downbeats with Beat This! for the current uploaded file. The beat results drive playback flashes on the media clock. The analysis receives audio only on the same computer. [Setup and benchmark results](../eval/sound_bench/README.md)
- **Extended harmony in Sound details.** The chord strip shows sevenths, suspended, diminished, augmented and power chords, with slash notation when a bass note differs from the root. The inspector also reports key clarity, major–minor balance, intervals, consonance, tension and chord-change rate.
- **Posters of what you hear.** While music plays, from the microphone or a file, its poster grows in the corner of Listen; press it to name, save or share it. The last 12 are kept by themselves under "Heard lately" in Songs: only chords and a name, in this browser, never the sound. A pause in the music starts a new poster, and so does another recognised song: the chords it already played move to its own poster.
- **Note colours.** The colour wheel in the header opens the twelve note colours as a piano keyboard, from every page. Press a key to choose your own colour for that note: chords, ribbons, posters, the AR camera and the glider all use it. The chord chart below it, also in the AR camera's settings, does the same for each major and minor chord; a minor chord is a darker shade of its note until you choose its own colour. Your colours are kept in this browser, and **Reset colours** brings SeeSound's own back.
- **Find your own colours.** In the note colours, a short game plays the seven white keys one by one and asks which of twelve colours each one is (`src/colourGame/`). There are no wrong answers. **Use my colours** gives them to the whole app; the black keys get a colour between their neighbours. It is a game, not a test for chromesthesia.
- **Song posters.** Every song in Songs has a poster made from its own chords, key and loudness, in twelve styles: hills, fireworks, stained glass, riso print, record, tunnel, town, cut paper, map, cloth, chord blocks and ribbon. Each style has several compositions, and the song picks its own: one song always looks the same, two songs differ. Shuffle shows another version and is remembered. The middle of the poster is the song's cover. Save it as a 1600 × 2400 PNG or share it. Songs added before posters existed use an even loudness until you add the file again.
- **Voice glider** (`glider.html`, the game button in the header). A high voice flies up, a low voice flies down. It learns the middle of each voice from the first moments, ignores the small shakes of a held note, and gives three lives and time to breathe. It needs no music and no model download, and also works with the arrow keys.
- **A flower for every song.** In the AR camera, Bloom opens a new ring of petals on every beat, in the colour of the chord. When the song ends (8 seconds without music) or you press Stop, its finished flower opens: name it, keep it in your garden or share it as a picture. Its two colours are the chords' roots the song spends most time on; its petals come from the title of an opened file, or else from those two notes and whether the first is minor, so the same song grows the same flower again when it is heard the same way. A song needs about 20 seconds. The garden holds up to 300 flowers as a few numbers each, in this browser only.
- **Door and World.** The same song as a place: chords roll out as hills, the melody hangs over them as northern lights, and each beat runs over the land. Door opens it where you press; World fills the view and keeps the camera in a small window. These looks never use person or player detection. The ribbons remain as the fourth choice, with their style in the settings.
- **Notes you can see.** With the ribbons, every melody note opens a form of light in its own colour that drifts up and fades: higher notes are higher, smaller and lighter. Its shape follows the ribbon style.
- **Record from the AR camera.** The round button in the camera records the picture, the chosen look, the chord name and the sound into one video (MP4 where the browser can, otherwise WebM), without the on-screen buttons. Save or share it afterwards. It stays on the device, stops by itself after 30 minutes, and finishes if you leave the app.
- **Sound review lab.** Open **Review lab** in Settings to check local audio or generated references, mark moments for review, import and export role-only reviews, and record parameter values to JSON or CSV.
- **Emotion space in Sound details.** The Emotion section displays live valence and arousal on a 2D plane with a 10 s trail, top CLAP descriptors (`warm`, `bright`, `dark`, `dreamy`, `aggressive`, `smooth`, `metallic`, `airy`), and supports an offline-trained CLAP head with a low-confidence fallback when no head is loaded.
- **Steady display.** The headline only changes when a new answer has held for 2.5 s. List rows swap only when one style clearly overtakes another. "Japanese" switches on at 55% and off below 40%. Scores are smoothed over time, not per update.
- **Japanese music detection.** An "Is it Japanese?" score and the likely style: J-pop, anime song, idol pop, J-rock, city pop, Vocaloid, enka, traditional (hōgaku) or taiko. *Not yet measured on real Japanese songs.* See `data/README.md` §8.1.
- **Quiet and external microphones.** Pick any input, such as a USB or interface mic. Quiet audio is boosted by up to +45 dB before analysis, and still works down to about −65 dBFS. Interfaces that put the mic on only one channel are handled. The level meter shows dB and how much boost was applied.
- **The style as light.** The bottom of Listen glows in the colour of the music's family. When two or three families are likely, each shows in its own colour and they melt into each other.
- **50 genres in 10 families.** Pop, Rock, Hip hop & R&B, Electronic, Ambient, Jazz & Blues, Classical, Country & Folk, World, and Vocal & Spiritual.
- **A "music or not" check.** The app says so when it hears sound that isn't music, or when it hears silence.
- **A colour wash** in the background, coloured by the family it hears. This is a placeholder until the real colour engine exists.
- **Runs on the device.** No audio leaves the browser.
- **Vision test build: who plays what, and where (still images).** A test lab at `/vision-lab.html` finds each performer, the instrument they hold and their stage position (left / centre / right) in photos, using a zero-shot detector (OWL-ViT, in the browser). It draws every stage on the image and measures accuracy against hand labels, and `npm run eval:vision` does the same from the command line. Every error is traced to the stage that caused it (detector, threshold, NMS, assignment or position). See [Vision test build](#vision-test-build). *Images only for now; live camera comes next.*

## Quick start

You need [Node.js](https://nodejs.org/) 22.12 or newer and Chrome or Edge.

```bash
git clone https://github.com/manojx2005/seesound.git
cd seesound
npm install
npm run dev          # open http://localhost:5173
```

The first launch downloads the models: about 51 MB on a computer with WebGPU, or 91 MB otherwise, then 34 MB for Japanese-style detection. Everything works while that is still downloading. After that the browser caches them.

| Command | What it does |
|---|---|
| `npm run dev` | Start the dev server with hot reload |
| `npm run dev:phone` | Start the dev server behind a Cloudflare quick tunnel and print https links for a phone (app and AR camera) |
| `npm run build` | Make a production build in `dist/` |
| `npm run preview` | Serve the production build |
| `npm test` | Run the unit and component tests (Vitest) |
| `python eval/live_eval.py --audio-root <dir>` | Genre evaluation on the live-noise test set (`data/live_testset/`), compared with the studio set |
| `python -m pytest eval/tests` | Test the Python genre evaluation code (`eval/genre_eval.py`, no model needed) |
| `npm run coverage` | Run the tests with a coverage report (needs 80% or more) |
| `npm run eval:notes` | Benchmark spectral note estimates against generated scores |
| `npm run eval:notes -- --model path/to/nmp.onnx` | Benchmark Basic Pitch ONNX with the same scores and degradations |
| `npm run eval:harmony` | Benchmark chords, bass, key profiles and other harmony measures on generated progressions |
| `npm run eval:songs -- --set test` | Benchmark live chord detection on real chord charts (ChoCo excerpts rendered as a band) under clean, room, crowd, phone and cheap-phone conditions; `--set dev` is the tuning split |
| `npm run fetch:chord-training` | Download the pinned open ChoCo collections (and Chordonomicon, for experiments) the chord prior learns from |
| `npm run build:chord-prior` | Learn chord-quality and chord-change probabilities from the open chord collections into `src/sound/harmony/chordPrior.json` |
| `npm run build:progressions` | Generate browser data from the local chord annotations |
| `npm run eval:progressions` | Evaluate next-chord prediction on held-out songs |
| `npm run eval:rhythm` | Benchmark tempo, beat accuracy and onset-grid measures with generated rhythms |
| `npm run eval:emotion` | Benchmark synthetic emotion probes, CLAP descriptor vectors and optional fitted affect heads |
| `npm run eval:sound -- --reviews path/to/reviews` | Merge role and parameter agreement into the current synthetic report |
| `npm run export:taxonomy` | Regenerate `data/taxonomy.json` for the Python evaluation code |
| `npm run validate:data` | Check the data team's CSV files |
| `npm run eval:vision` | Measure performer / instrument / position accuracy on labelled images (`-- --help` for options) |
| `npm run build:styles` | Recompute the Japanese-style text embeddings after editing `src/style/styles.js` |
| `npm run build:descriptors` | Recompute the CLAP descriptor text embeddings after editing `src/sound/extractors/descriptorPrompts.js` |

The [local note corpus setup](../eval/sound_bench/README.md) covers MIDI export, optional SoundFont rendering, and evaluation of a rendered manifest.

To evaluate local Ballroom or GTZAN-Rhythm files, use `npm run eval:rhythm -- --corpus path/to/manifest.json`. The manifest uses the same local 48 kHz PCM format as the note bench, with `bpm` and sorted `beats` in seconds for each clip.

### Chord progression data

Practice uses **2,733 distinct song entries** for chord lookup, including 734 McGill Billboard songs, 909 POP909 songs, 499 Brazilian MPB compositions, 26 Hindi excerpts, the Wikifonia lead sheet for 上を向いて歩こう (Sukiyaki) and four ChoCo collections (100 RWC-Pop, 217 Isophonics, 185 USpop2002 and 62 Robbie Williams recordings). RWC includes 80 Japanese-language originals with mostly romanized credits. Hindi excerpts support English and Devanagari spellings and only supply suggestions where recent chords align. Nine additional Japanese titles can use a linked POP909 cover after at least six exact transposed changes. These suggestions are labelled as covers and excluded from the song count and mismatch checks. MPB lookup uses composer credits. Recognition still depends on the selected recognition service or local library.

Download Billboard following the [source notes](../data/progressions/SOURCES.md), run `npm run fetch:progressions` for the other releases, then `npm run build:progressions`. The [distributed credits](../public/progression-credits.txt) accompany the app. The generated data is about 213 kB gzipped, including a lazy song catalog.

Run `npm run eval:progressions` to reproduce the [evaluation](../eval/progressions/2026-12-14/report.md). Over 269 held-out songs, top-1 / top-3 accuracy was 32.09% / 62.63% for theory, 45.62% / 73.94% for corpus and 63.85% / 84.30% combined. Repeats plus theory scored 62.31% / 80.28%. These figures use annotated changes and estimated keys where necessary.

### Song identification setup (optional)

Recognition from **your library** needs no setup: use "Add songs…" in the panel, and name files `Artist - Title.mp3` to get lyrics and album art.

**Automatic chord charts.** In **Songs & library**, adding an audio file also extracts timed chords on your device. This works across languages, including Japanese and Hindi, without a catalogue entry. The library saves the chart and fingerprint in this browser and discards the audio. Re-add older files once to generate their charts. Removing an entry deletes both.

Play the same recording near the microphone and open **Play along**. Once recognised, the saved chart drives Now, Next and the colour lane. If recognition lapses, live prediction resumes. Chords are estimates limited to major and minor triads. Dense mixes, alternative tunings and fast changes can reduce accuracy.

**Play from your own sheet music.** Press **Sheet music** in Play and choose a PDF, photos of the pages, or a MuseScore (`.mscz`, `.mscx`), MusicXML (`.musicxml`, `.mxl`) or MIDI (`.mid`) file, or take one of the pieces under **Free sheet music**. Start the microphone and play: the staff waits at each note until it hears it, names a wrong note, and at the end lists the bars to play again. **Play through** does not wait: play the whole piece, and when the last note has died away (or you press **Finish and score**) it gives a mark out of 100, the share of notes and chords that were right, and the bars to practise. For music on one treble staff a **capo** can be set: the notes and chords on the page change to what is pressed with it, and the song keeps its key; notes too low for a guitar with that capo go up an octave. A switch chooses what is shown beside the staff. **Notes** shows the note's name (E, and ミ or Mi) and only its place, as string and fret counted from the capo, as string and finger, or as a piano key; octave numbers such as C4 are never shown. **Chords** shows the chord's name and its full drawing, to strum. The chord names stand above the staff in both. Names printed on the page are used (PDF, MusicXML, MuseScore); without them they are worked out from the notes (`src/score/barChords.js`), major and minor only, so they are a guess. **Listen** plays the music and moves along the staff. Everything else is under **More**: the instrument, the part, easy chords (three or four strings and fewer fingers), the capo with its easiest place, repeating one bar, the speed of the example, and a small game, **Find the note**, that asks where ten notes of the piece are. A score with several instruments can be heard one by one or together, so one's own part can be left out and played instead; this comes from the file, so a recording cannot be taken apart this way. A guitar sounds an octave below a page in the treble clef, and that is allowed for. Tablature in a MusicXML or MuseScore file says where notes are played and is not read as a second hand. The drawn chord may be strummed instead of the note: every strum is judged once, by the trained chord model (`src/score/strumReader.js`), the right chord moves one note on, and another one is named and waited for. Both hands or one, any part, at your own speed. It checks pitches, not rhythm, and repeats are played once. The file is read on the device, and the last 12 scores stay in this browser. A page does not say how a transposing instrument sounds, so for PDFs and photos that can be chosen (guitar, B♭ trumpet, alto sax…). On generated notes through a simulated cheap phone microphone (`eval/score_check.mjs`), it followed every melody, scale and chord to the end and let through 9 of 200 wrong single notes, mostly an octave off. In 15 real pieces played that way (their first 40 notes or chords, 0.6 s each), it reached the end or the last note in 14; a repeated low cello note held up the other, where the note has to be played again. On guitar it marked 1 to 10 of those as wrong although they were right. A chord with one note left out is accepted more often (23 of 102 altered chords). Playing through (`eval/score_through.mjs`): on generated performances through the same microphone, a faultless one got 90 to 100, and one with 15 in 100 notes wrong or left out got 70 to 92 where 85 was true; about half of the mistakes were marked at their own note, the others beside it or not at all, so take the mark as a guide. On recordings of two real guitarists (30 solo takes from GuitarSet, `eval/score_guitar_real.mjs`) 95.5% of the right notes were heard and 7.3% of the wrong ones let through; through a simulated cheap phone microphone, 94.7% and 13.4%. Playing them through without a mistake gave about 91 of 100 on average, so a mark there is a little strict; about one deliberate mistake in five went unnoticed, and one in three through a cheap phone. Other real instruments have not been measured.

**Write your own sheet.** Under **Sheet music**, **Write your own sheet** opens an empty page over a piano in the notes' colours (`src/score/write/`). Choose a length and press keys: each note sounds and appears on the staff. **Together** puts the next key on the same note, for chords. Tap a note to change it, or a gap to write there. **Practise** opens the page for practice like any other score. Sheets are kept in this browser after every change, under **Your sheets**; **Save as a file** makes a MusicXML file that MuseScore opens. On a computer, A to G write notes, 1 to 5 set the length, `.` dots it, R is a rest, the arrows move, Backspace deletes and Ctrl+Z undoes. There are quarter-note beats only (2/4, 3/4, 4/4), one staff, and no triplets or key signatures.

**Other instruments.** Play has drawings for guitar, bass guitar, ukulele, violin, viola, cello, double bass and piano (`src/learn/instruments.js`). Violin, viola, cello and double bass have no frets, so the lines are dashed and the finger lies on its line; the words say the string and the finger of first position ("D string, 4th finger"), or higher up how many semitones above the open string. On a bass and the bowed instruments one note follows another: they get the tune of a sheet written for something else, moved by octaves to where the hand lies best while the page stays as it is (`src/score/fitInstrument.js`), a chord is shown as its root and its other notes, and in a song without a sheet the root of each chord is played. A part is left as written when it is named for the instrument, or names nobody, is in the instrument's clef and can be played as it stands; a bass page then sounds an octave lower, as bass music does. A phone hears little of a low string but its overtones, so for these instruments the note is found from the whole row of them (`src/score/lowNote.js`). On generated notes, clean and through a cheap phone, every instrument was followed through its first position and a tune to the end, with 0 to 2 of 18 wrong notes let through (`node eval/score_lines.mjs`). In songs without a sheet (`node eval/score_song.mjs phone bass`) bass and cello were on time at 48 of 48 chords, with 3 of 48 wrong notes let through on a cello by phone; a ukulele at 45 clean and 47 by phone, with 4 and 5 of 48 wrong chords let through, mostly a minor chord and its relative major, which its high strings hardly tell apart. Real instruments were not tried, and wind instruments have no drawings.

**A band's sheet, played alone.** A score with several instruments asks once what you play. **For one player** takes the tune, wherever it goes, moves it by whole octaves to where the instrument can reach it, and gives it the chords of all the instruments together, or those printed on the page (`src/score/onePlayer.js`). You can also choose one instrument: it gets the band's chords too, since a bass line alone says little about them. From the PDFs of 11 such scores the tune was the same as from the files behind them, but for 5 of 107 notes in one. The chords can differ in a large orchestral score, where a page does not say how every instrument sounds: a MuseScore or MusicXML file is safer there.

**Practise a song without a sheet.** Open a recording or a saved song in Play, or let a song play into the microphone until four chords were heard, and press **Practise the chords** (`src/score/songScore.js`). The chords go by one after another; strum the one that is shown, as often as you like, and the next one comes. Easy chords, the capo, repeating, playing through to a mark and the example at the song's own speed work as they do with a sheet. The tune itself is not taken from a recording. On generated guitar (`node eval/score_song.mjs`) all 96 chord changes were followed, clean and through a cheap phone; on a generated piano (`clean piano`, `phone piano`) 92 and 91 of 96. None of the wrong chords got through.

**Free sheet music.** Eleven pieces come with the app, easiest first: "Twinkle, Twinkle" and ten for guitar by Carulli, Sor, Aguado and Carcassi, who all died before 1860. The editions come from [Music for Classical Guitar](https://music4classicalguitar.github.io) under CC BY-NC-SA 4.0, are unchanged, and are credited in `public/sheets/CREDITS.txt`. A piece is fetched when it is opened (20 to 45 kB); the list of scores opened before stays for one's own. Below them are links to Mutopia, Music for Classical Guitar and IMSLP, where each piece has a licence of its own. There is no list of well-known songs to pick from: their music is protected. For those, open your own sheet, or a recording and practise its chords.

**How pages are read.** A PDF made by a notation app is read from what it draws (`src/score/pdf/`), in about a second: against the MIDI files of ten public-domain Mutopia scores, 98.9 to 100% of the notes agreed. Those were made with LilyPond and measured with an earlier version of the reader. Against the files behind them (`node eval/score_pages.mjs`), 12 PDFs from Finale had 98% of their notes right and 27 of guitar music from MuseScore (14 pieces, most in two versions) nearly all. The rhythm is read as well, from stems, beams, flags, dots, rests and time signatures: 82% of the right notes from Finale and 97% of those from MuseScore stood at the right place in their bar. The reader was improved on these same sheets, so others may do worse. Pages with many voices or unmarked triplets are the weak point. A printed tuning or capo is followed for tablature. PDFs from Sibelius have not been tried. Photos and scanned PDFs (`src/score/photo/`) are straightened and read by homr's model in the browser. It is downloaded once (100 MB) and takes roughly 20 to 60 s a page on a computer. Measured on the first page of the Finale sheets (`node eval/score_photos.mjs`), without the orchestral score and the page of tablature, so ten: 2,475 of 2,553 notes were right in scans, with 110 invented. In simulated photos nine of the ten had 2,026 of 2,119 right, with 107 invented, but one page was hardly read at all (60 of 434). Nine photographed guitar pages from MuseScore had 2,183 of 2,657 right, between 69 and 100% a page. The edge of the table and tablature are left out; the numbers of tablature are not read from pictures, and neither is an orchestral score with twenty small staves. The reader's limits were set on these same pages. It has not been tried on real photos or a phone, and handwriting is not supported. Check a photographed score against the paper.

The model files are not in the repository. For development, put homr's encoder and decoder in `~/.seesound-score-models/` as `encoder.onnx` and `decoder.onnx` (`src/score/photo/models.js` lists their sizes and checksums). A published site needs them hosted with CORS and `VITE_SCORE_MODELS_URL` set to that folder at build time; without them only photos and scans stop working.

**Lyrics in Play along.** For a recognised song with an artist and title, Play along automatically requests lyrics. For an unidentified file named `Artist - Title.mp3`, select **Find lyrics online**. The lookup sends the artist and title to online lyrics providers. Audio stays on the device during this lookup. Lyrica may cache results locally.

The current and upcoming lines show the chords overlapping each phrase when a timed chart is available. Seeking or pausing a file updates both lyrics and chords from the same player. Use **− / +** to shift lyrics by half a second per click for recordings with a different intro. Word highlighting depends on provider timing. Untimed lyrics are available as expandable text.

**Optional Lyrica setup** for Vite dev and preview servers. Install [uv](https://docs.astral.sh/uv/) and Git, then run these commands once from a terminal with a home directory variable (`$HOME` in PowerShell or Bash).

```sh
git clone https://github.com/Wilooper/Lyrica.git "$HOME/.seesound-lyrica"
git -C "$HOME/.seesound-lyrica" checkout 1503e0008c804a31f8db8f3a7b9197c74f1cd609
uv venv --python 3.12 "$HOME/.seesound-lyrica/.venv"
uv --directory "$HOME/.seesound-lyrica" pip install -r requirements.txt
```

Run SeeSound normally. The server invokes Lyrica on demand. Static builds without a server bridge and failed Lyrica lookups fall back to LRCLIB.

**AcoustID** (audio files): create a free application key at [acoustid.org/new-application](https://acoustid.org/new-application) and set `ACOUSTID_CLIENT_KEY` in `.env.local`.

**Online, any song from the mic** — set one of these (Shazam wins if both are set):

- **Shazam** (recommended: faster, short clips, synced lyrics): sign up at [rapidapi.com](https://rapidapi.com), subscribe to the free Basic plan of the [Shazam API by apidojo](https://rapidapi.com/apidojo/api/shazam), and copy your `X-RapidAPI-Key` into `SHAZAM_RAPIDAPI_KEY`. It's an unofficial wrapper, not an Apple product, so it may change or disappear.
- **AudioTag**: sign up for free at [audiotag.info](https://audiotag.info), create a key at [user.audiotag.info](https://user.audiotag.info) under "API keys", and put it in `AUDIOTAG_API_KEY`.

```bash
cp .env.example .env.local        # Windows: copy .env.example .env.local
# fill in SHAZAM_RAPIDAPI_KEY= and/or AUDIOTAG_API_KEY=, then restart npm run dev
```

The keys are read only by the dev server (`server/identifyPlugin.js` adds them to requests sent to Shazam, AudioTag and AcoustID), so they never reach the browser or git. `GET /api/identify` tells the page which service is active and what clip to record (length and sample rate), never the key. AudioTag doesn't allow browser calls anyway (it sends no CORS headers); the server route uploads the clip and polls for the result.

> **Windows PowerShell:** if `npm` says scripts are disabled, use `npm.cmd` (for example `npm.cmd run dev`).

### Testing on a phone (including the AR camera)

The easiest way: on the computer, press **Open on your phone** on the home screen and scan the QR code. It opens a public link to this dev server, which ends when the server stops.

Phones only allow the microphone and camera on an https page. `npm run dev:phone` tries a free [Cloudflare quick tunnel](https://developers.cloudflare.com/cloudflare-one/connections/connect-networks/do-more-with-tunnels/trycloudflare/) first and, if Cloudflare refuses it (`status 429` rate limit) or `cloudflared` isn't installed, automatically falls back to **local-network HTTPS** with a self-signed certificate and prints a QR code in the terminal. You can also skip the tunnel and go straight to local HTTPS with `npm run dev:lan`.

1. Optional (for the tunnel): install cloudflared once with `winget install --id Cloudflare.cloudflared` (macOS: `brew install cloudflared`).
2. Run `npm run dev:phone` (or `npm run dev:lan` on the same Wi-Fi).
3. Open the printed `/ar.html` link — or scan the terminal QR code — on your phone, tap **Start camera and microphone** and allow both.

**Accepting the self-signed certificate in local HTTPS mode** (once per phone):
- **iPhone (Safari):** tap **Show Details** → **visit this website** → **Visit Website**.
- **Android (Chrome):** tap **Advanced** → **Proceed to `<LAN-IP>` (unsafe)**.
- Both devices must be on the same Wi-Fi network. On first run, Windows Firewall may ask to allow Node.js on Private networks. Guest or school Wi-Fi with client isolation blocks device-to-device connections.

**Testing without a live band & diagnostics:**
- **Demo mode:** tap **Demo** on the AR start screen to play a built-in `C – Am – F – G` progression with a click track (synthesised with Web Audio, no audio files) through the same live tracker.
- **Debug overlay (`?debug`):** open `/ar.html?debug` to show a compact diagnostic overlay with frame rate, input level (dBFS), detected chord & confidence, melody note, tempo (BPM), beat count, audio-to-light latency, beat prediction lead, analysis time per chunk, source, cross-origin isolation, and wake-lock status.
- **Melody beam:** the right-hand beam follows the live melody note using the lightweight spectral pitch estimator (falling back to the key colour when silent); pass `?melody=off` to disable it for CPU comparison.

**Adding to your home screen (full screen):**
- **iPhone (Safari):** open `/ar.html`, tap the **Share** button → **Add to Home Screen**.
- **Android (Chrome):** open `/ar.html`, tap the **⋮** menu → **Add to Home screen** (or **Install app**).

**Notes:**
- The Cloudflare tunnel link is public and changes every run; local HTTPS exposes the dev server to anyone on your Wi-Fi. In both phone modes, online song identification would use your API keys, and the checklist API stays off.
- **iPhone Safari & headers:** Safari ignores `Cross-Origin-Embedder-Policy: credentialless`, so `crossOriginIsolated` is `false` there. The AR page (`ar.html`) runs only the harmony tracker with no ML workers or `SharedArrayBuffer`, so it works normally on iPhone Safari.

## How it works

```
 microphone (any input) / file
        │
        ▼
 AudioWorklet ── all channels ──► mix to mono (dominant channel wins) ──► ring buffer (last 6 s)
                                                     │  as soon as the model is free, if louder than -68 dBFS
                                                     ▼
                              boost to -20 dBFS (max +45 dB) ─► resample to 16 kHz and 48 kHz
                                                     │
                                                     ▼
              Web Worker ─┬─ AST (AudioSet): WebGPU 4-bit, or CPU 8-bit on 4 threads ─► genre scores ──┐
                          └─ CLAP audio model (8-bit) ─► audio embedding                                │
                                     │  compared with stored text embeddings of style descriptions     │
                                     ▼                                                                  ▼
                        Japanese-style scores ─► smoothing ─────────────────────────► summary ─► React UI
```

- **How the models combine** (`src/ui/display.js`): AudioSet decides "is it music?" and gives the genre; CLAP gives the Japanese verdict. Detailed styles are not named for now: [notes for building our own](detailed-styles.md).
- **Speed:** the dev and preview servers send cross-origin isolation headers (COOP/COEP), so the CPU model can use several threads. With WebGPU the genre model runs on the graphics card instead (about 0.7 s per analysis on an integrated GPU, against about 5.6 s on the CPU). If the GPU path fails, it falls back to the CPU automatically.
- **Japanese styles:** [CLAP](https://huggingface.co/laion/clap-htsat-unfused) matches audio against text. Each style (and some contrasting non-Japanese styles) is described in words in `src/style/styles.js`. Their text embeddings are computed once (`npm run build:styles`), so the browser only loads CLAP's 34 MB audio model.
- **Model:** the [Audio Spectrogram Transformer](https://huggingface.co/MIT/ast-finetuned-audioset-10-10-0.4593) trained on AudioSet. It runs through [transformers.js](https://huggingface.co/docs/transformers.js) using the 8-bit copy at `Xenova/ast-finetuned-audioset-10-10-0.4593`.
- **Multi-label scores:** AudioSet clips can have several labels at once, so each label gets its own sigmoid score instead of sharing a softmax. A family is as strong as its strongest genre.
- **Smoothing:** an exponential moving average stops the genre from flickering between updates.
- **More labels for free:** the same model also scores instruments (guitar, drums, violin…) and moods (happy, sad, exciting…). These are the next things to add to the output.

## Vision test build

The camera side is being built and tested on **still images** first, so each part can be checked on its own before it runs live.

```
 image ─► detector (OWL-ViT, text prompts) ─► normalize ─► score threshold ─► NMS ─► who holds what + drop audience ─► stage position ─► SceneFrame
          src/vision/detector.js               └──────── src/vision/postprocess.js ────────┘  assign.js, audience.js          position.js     pipeline.js
```

- **One slow stage, the rest instant.** Only the detector needs the model. Its raw output is kept (with a very low threshold), so every later stage can be re-run with new settings in milliseconds: move a slider in the lab, or use `--raw-in` on the command line.
- **Every stage's output is kept** (`runPipeline().stages`), so a wrong answer can be traced. The lab draws them as switchable layers: all detections, after threshold + NMS, final performers, the labels (green dashed) and the errors (red).
- **Errors name their cause:** `detector`, `threshold`, `nms`, `assignment`, `audience` or `position`. The report counts errors by cause, so you know which stage to fix first.
- **Oracle mode** feeds the labels' own boxes in place of the detector. Anything still wrong is then a bug in assignment or position, not the model.
- **Who holds what** is geometric for now: an instrument belongs to the person it overlaps most (a drummer who is mostly *inside* the kit's box counts too). Each person gets at most one instrument; microphones lose ties against real instruments. Pose ("hands on the instrument") can replace `associationScore()` later without touching the rest.
- **The audience is left out** (`src/vision/audience.js`), by two rules with their own settings: people **cut off by the bottom edge** who start low in the frame (heads in front of the camera, `audienceLine`), and people **well below the highest instrument player** (a crowd further back, `belowStage`). Holding a real instrument always makes someone a performer; a microphone doesn't, because mic stands stand in front of the crowd. People on stage pick instruments first, so a head in front of the drum kit can't take it from the drummer. The lab shows removed audience as a grey layer, and labels can list `audience` boxes to measure the filter.
- **How to use it:** with `npm run dev` running, open `http://localhost:5173/vision-lab.html`, add images, press *Load model* then *Run model on new images*, and load a labels file. The labelling format, metrics and command-line examples are in [`data/vision_testset/README.md`](../data/vision_testset/README.md). The lab can run ten detectors (OWL-ViT, OWLv2, Grounding DINO, D-FINE Objects365, RF-DETR, RT-DETR) on the CPU or the GPU (WebGPU).

### Comparing detectors on the GPU (prototype)

`eval/vision_bench/` is a Python bench that runs 28 detectors on an NVIDIA GPU: OWL-ViT/OWLv2, Grounding DINO, MM-Grounding-DINO, YOLO-World, YOLOE, D-FINE (Objects365 and COCO), RF-DETR, RT-DETR, YOLO11 and YOLO26. It saves each one's raw output in the same format the lab reads. All scoring stays in the JavaScript above, so every model is judged the same way. Classes, prompts and each model's label names live in one file, `src/vision/classes.json`, shared by both sides.

```bash
cd eval/vision_bench
export UV_PROJECT_ENVIRONMENT=~/.seesound-bench-venv     # keep the ~5 GB environment out of synced folders
uv sync                                                  # Python 3.12, PyTorch + CUDA, transformers, ultralytics, rfdetr
uv run --no-sync python -m seesound_bench.run --list
uv run --no-sync python -m seesound_bench.run --labels labels.json --images <folder> --models all --out out/
cd ../.. && npm run compare:vision -- --labels labels.json --raw-dir eval/vision_bench/out --sweep --combine yolo26n+owlvit-b32
```

`--combine person+instrument` pairs a people-only detector with an instrument detector. `--sweep` finds each model's best score thresholds, because models score on different scales; it's tuned on the test images themselves, so it's optimistic. A first run on 4 photos (too few to trust) found people easy (YOLO26n: 31 ms), while instrument type (bass vs electric vs acoustic guitar) was the weak point for every fast model. YOLO-World v2 L was the best fast option: 46 ms per image, every instrument family right, guitar type often wrong. All licences are fine for this non-commercial project. Ultralytics models are AGPL-3.0.

## Project structure

```
src/
├── audio/          capture (AudioWorklet routing), resampling, ring buffer: no framework code
├── genre/          genre taxonomy, scoring, smoothing, MusicFrame builder: pure functions
├── model/          Web Worker that loads and runs the model
├── hooks/          useGenreListener: connects audio, worker and React state
├── components/     React UI (StartScreen, Stage, Controls, Scores, inspector)
├── ui/             pure helpers for UI text and colour strength
├── vision/         camera side: detector, pipeline stages, SceneFrame (no React)
│   └── eval/       labels, matching, metrics with error causes, reports
├── vision-lab/     the vision test lab page (vision-lab.html)
├── App.jsx
└── main.jsx
public/
└── capture-worklet.js   audio-thread processor
tests/              Vitest unit and component tests, plus the AudioSet label list
data/               taxonomy.json and dataset manifests (no audio files)
docs/               project plan and week-1 checklists
scripts/            build helpers
```

Planned folders: `src/visual/` (colour renderer), `eval/` (evaluation notebooks and reports) and `design/` (exported design work).

## The shared data formats

Every module talks through two small formats. That way the audio, vision and visual work can happen in parallel using fake data.

```js
// MusicFrame: what the audio side hears
{
  t: 18342.5,                    // ms, performance.now()
  isMusic: 0.93,
  genre: { top: "Techno", family: "Electronic",
           scores: { "Techno": 0.61, "House music": 0.34 } },
  mood: { "Exciting music": 0.52 },                 // planned
  instruments: { "Synthesizer": 0.71 },             // planned
  features: { loudness: 0.72, pitchHz: 220, beat: true }  // planned
}

// SceneFrame: what the camera sees (planned)
{
  t: 18340.0,
  performers: [
    { id: 3, box: [0.12, 0.30, 0.18, 0.55],        // x, y, w, h as 0–1 fractions
      instrument: "Electric guitar", conf: 0.88, playing: true,
      position: "left" }                            // left | center | right, as the camera sees it (proposed)
  ]
}
```

The genre part of `MusicFrame` is already produced by `toMusicFrame()` in `src/genre/scoring.js`. `SceneFrame` is produced by `runPipeline()` in `src/vision/pipeline.js` (from still images for now). `playing` stays `null` until pose or sound matching exists. `position` is a proposed addition: agree it with the team before relying on it.

## Roadmap

| Phase | Demo | Main work |
|---|---|---|
| **0 · Week 1** | Genre from the mic or a file ✅ | Genre prototype, test set and baseline accuracy, research and wireframes |
| **1 · Weeks 2–4** | Music becomes live colour | Real-time pitch, beat and loudness; instruments and mood; renderer v1 with 3 presets |
| **2 · Weeks 5–7** | Colour around each player on camera | Instrument and performer detector, "who is playing", tracking, camera overlay |
| **3 · Weeks 8–10** | Field test at a real gig | Matching sounds to players, phone performance, profile editor, installable web app (PWA) |
| **4 · Later** | Plug into other apps | JS SDK for music apps, native or AR app |

## Team

| Role | Owns |
|---|---|
| **ML and integration** | Audio and vision models, the shared data formats, the repo, the weekly demo |
| **Data** | Datasets and labelling, evaluation reports, colour-mapping data |
| **UI/UX** | Synesthesia research and interviews, Figma designs, the React UI and colour renderer, usability tests |

The full plan is in `docs/plan.html` and the day-1 checklists are in `docs/week1-checklist.html`. Open either file in a browser.

## Contributing

1. **Branch from `main`** using `feat/…`, `fix/…`, `data/…` or `design/…`, for example `feat/beat-detection`.
2. **Write the test first** for any new logic. Keep coverage at 80% or more (`npm run coverage`).
3. **Commit messages** follow [Conventional Commits](https://www.conventionalcommits.org/): `feat:`, `fix:`, `test:`, `docs:`, `refactor:`, `chore:`, `perf:`.
4. **Open a pull request** with a short description and a screenshot or clip for anything visual. One other teammate reviews it.
5. Don't change `MusicFrame` or `SceneFrame` without agreement from all three people.

**Code style:** keep functions small and pure where you can, and never mutate shared data (return new objects). Audio and ML code must not import React.

## Data and privacy rules

- **No audio, video or datasets in git.** Keep them on the team's shared drive, and commit only manifests (`*.csv`), notebooks and reports.
- **Record the source and licence** of every clip. GTZAN and YouTube clips are for internal evaluation only.
- **Ask for consent before any interview or recording.** Keep personal data out of the repo.
- **The camera and mic stay on the device** unless "Identify songs online" is switched on: then short clips (5 s for Shazam, 12 s for AudioTag) go to the configured service for recognition. It's off by default, and nothing is ever recorded or stored.

## Licences of the models

| Model | Licence | Use |
|---|---|---|
| AST (AudioSet) | BSD-3-Clause | quick genres, music check |
| [Basic Pitch (Spotify)](https://github.com/spotify/basic-pitch/blob/v0.4.0/LICENSE) | Apache-2.0 | polyphonic notes |
| CLAP (LAION) | Apache-2.0 | Japanese styles |
| [MediaPipe Selfie Segmentation](https://huggingface.co/onnx-community/mediapipe_selfie_segmentation) (Google) | Apache-2.0 | AR: people's outlines, so ribbons pass behind them |
| stream-audio-fingerprint (landmark fingerprinting) | MPL-2.0 | offline library recognition |
| rusty-chromaprint-wasm (Chromaprint) | MIT | file fingerprints |
| AcoustID database | free for non-commercial use (CC BY-SA data) | file identification; needs a free key |
| Shazam API by apidojo (RapidAPI, unofficial) | RapidAPI terms; free Basic plan ≈ 500 requests a month | opt-in; sends 5 s of audio per identification |
| AudioTag (song recognition) | free for non-commercial use (3 h of audio a month) | opt-in; sends 12 s of audio per identification |
| LRCLIB (lyrics) | open, free | lyrics text belongs to its rights holders. Display only, don't redistribute |
| [Lyrica](https://github.com/Wilooper/Lyrica) | MIT (software) | Optional lyric lookup. Lyrics remain subject to their respective rights and provider terms. |
| iTunes Search / Apple Music artwork | Apple's terms | album art and genre, display only |
| [homr](https://github.com/liebharc/homr) weights (after Polyphonic-TrOMR), unchanged | CC BY-SA 4.0 | reads photos and scans of sheet music |
| Ten guitar pieces from [Music for Classical Guitar](https://music4classicalguitar.github.io), unchanged | **CC BY-NC-SA 4.0** | free sheet music in Play: **non-commercial use only** |
| [PDF.js](https://github.com/mozilla/pdf.js) | Apache-2.0 | opens PDFs |
| Bravura, Leland, Finale Maestro and Broadway, Gootville, Petaluma, MScore, MuseJazz | SIL OFL 1.1 or as in [MuseScore's fonts](https://github.com/musescore/MuseScore/tree/main/fonts) | small bitmaps of their symbols, to recognise notes in PDFs |

## Known limits

- AudioSet's genre labels come from YouTube and lean towards Western music, so some genres will be confused. The baseline evaluation will measure how much.
- Library recognition only knows songs you've added. Album art and genre for library songs come from iTunes, and only when the artist and title match exactly.
- AcoustID identifies whole files; it isn't meant for short mic clips (Shazam, AudioTag or the library handle those).
- The live chord colours fold every chord into major or minor (Sound details shows sevenths, sus, dim, aug and power chords). Chords lag a real change by a few hundred milliseconds, strummed guitar with loud drums is the hardest case, and dense mixes or heavy distortion can blur it. The real-song benchmark uses real chord charts and timings but a synthesized band, so it is not yet a measurement on real recordings.
- Instrument detection depends on the AudioSet model hearing the instrument; bass is hard to hear through a phone microphone, which removes most sound below about 180 Hz. Beat tracking needs a clear pulse (drums or strong attacks) and can lock onto half or double time; tuning is assumed to be A = 440 Hz.
- Japanese-style detection relies on text descriptions and **hasn't been measured on real Japanese recordings yet**. Expect mistakes, especially between J-pop, K-pop and Western pop.
- The 4-bit GPU model is less confident than the 8-bit CPU model: it ranks genres the same way, with lower percentages.
- Without WebGPU (older browsers, or some laptops), each analysis takes several seconds on the CPU.
- Cross-origin isolation uses `credentialless`, which Chromium browsers support. Other browsers fall back to a single CPU thread.
- Not yet tested with loud, distorted concert audio.
- Only tested in Chromium browsers so far.
- The vision test build uses a general zero-shot detector, not one trained on stages. A first check on two real gig photos found every performer, but mixed up bass and electric guitar, and gave a drummer hidden behind the kit the wrong instrument. Expect many false instrument boxes until there's a trained detector; the real numbers will come from the labelled test set. Stage position uses fixed thirds of the image, so a performer near a boundary can land in the next column.

---

## Licence

SeeSound's own code is under the [MIT licence](../LICENSE). These parts are not covered by it and keep their own terms:

- **`public/sheets/*.mscz`**: CC BY-NC-SA 4.0, [credits](../public/sheets/CREDITS.txt), non-commercial use only.
- **Chord data and what is derived from it**: CC BY 4.0, CC0 and MIT, [credits](../public/progression-credits.txt) and [sources](../data/progressions/SOURCES.md).
- **Test set lists and labels in `data/`**: the clips, images and annotations they describe belong to their owners; see the `license` or `licence` column and the README or card beside each.
- **Models, libraries and services** the app downloads or calls: see [Licences of the models](#licences-of-the-models).

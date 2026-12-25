# Sound lens plan: extract every sound parameter chromesthesia needs, accurately, and let experts check it

> **Living plan for any agent (Claude, Gemini, Codex) or teammate.** Read it fully before coding, follow §15, and **update the Status log (§17) whenever you finish a task.**
> Branch: `feat/sound-parameters` (from `main`). Research basis: `docs/chromesthesia-research.md` (read §2–§4 there first). Project plan: `docs/plan.html`. Data formats and rules: `README.md`.
> The vision prototype (camera) is paused on branch `feat/vision-test-build`. Don't mix it into this work.

---

## 1. Goal

SeeSound shows music the way people with chromesthesia might see it. Before anyone decides *which colour goes with what* (that comes later, from synesthete interviews and the mapping work), the app must:

1. **Extract every sound parameter that research links to synesthetic colour, shape, size, movement and position.** Examples: individual notes with their spelled names, pitch height, key, chords, timbre (spectral centroid, harmonicity, percussive loudness, richness), loudness, rhythm, mood, voice, instruments, space.
2. **Measure how accurate each one is**, on clean music and in concert conditions, with every error traced to the step that caused it.
3. **Show every parameter on the SeeSound page** in plain language, so **experts can check it**: musicians, music-theory teachers, audio engineers and synesthetes. Their verdicts are recorded and become part of the accuracy report.

Out of scope here: the colour mapping itself (profiles, `mapping.json`), the final renderer, and the camera.

## 2. What the research requires (summary of `docs/chromesthesia-research.md`)

| Finding | Requirement for this plan |
|---|---|
| Tone-colour synesthesia works **note by note**; colour follows the **pitch class**, and on average forms a rainbow (do = red … si = violet) | Polyphonic **note events** with pitch class, octave, onset, duration, loudness. Pitch class must be very accurate |
| Colour follows the **note name** (C♯ reddish, D♭ yellowish) | **Spelled note names** chosen from the key context, in letters *and* fixed do-re-mi (the Japanese synesthetes in Itoh et al. used solfège) |
| Pitch class depends on the band's **tuning** | A **tuning estimate** (cents from A = 440 Hz), used by all pitch-class code |
| Higher pitch = **lighter**, higher in space, smaller | **Pitch height / register** per note and overall; **melodic contour** |
| **Timbre** changes saturation and shape. Spectral centroid, harmonicity and percussive loudness predicted synesthetes' colours (Reuter et al. 2025); fewer partials = less saturated | Timbre features: **spectral centroid, harmonicity, percussive loudness, richness (partials)**, plus instrument identity |
| **Loudness** drives brightness and size | **Perceived loudness** (EBU R128 LUFS), accents, dynamics |
| **Key** and **chords/intervals** are inducers | Key with clarity, mode, extended chords, intervals, consonance, tension |
| Non-synesthetes map through **emotion** (major/fast → light, saturated, yellow) | Moods, **valence/arousal**, tempo, mode |
| Forms **move** and appear **in space** | Contour, onset rate, beat; stereo position and width |
| Synesthetes are **individual but consistent** | Every parameter stored and exposed (profiles can use anything); values must be **stable** (no drifting smoothing) |
| Some react to **voices** or **everyday sounds** | Voice types, speech, non-music sound events |

## 3. What exists today (verified 2026-12-09; re-check before relying on it)

| Area | Code | Facts that matter |
|---|---|---|
| Capture | `public/capture-worklet.js` | Posts all channels in blocks of **2048 samples** (~43 ms at 48 kHz). The mono mix happens on the main thread in `src/audio/loudness.js` (`mixToMono`) |
| Session and data flow | `src/hooks/useGenreListener.js` (322 lines) | Owns the engine, a 30 s ring buffer (`src/audio/ringBuffer.js`), the harmony tracker (run on each chunk, ~1 ms), the AST worker (last **6 s**, 16 kHz) and the MAEST worker (last **30 s**, every 5–15 s) |
| Harmony and rhythm | `src/harmony/tracker.js` (+ `chroma.js`, `chords.js`, `key.js`, `colors.js`), `src/rhythm/` | Decimates to ~11 kHz; hop 256 (~21 ms); onset FFT 1024; chroma FFT 4096; tempo 60–180 BPM from 8 s of onsets; chord = 24 major/minor triads; key = Krumhansl–Schmuckler; **assumes A = 440 Hz** |
| AST | `src/model/classifier.worker.js`, `src/genre/` | Scores all **527 AudioSet labels**, but `pickScores(…, RELEVANT_LABELS)` keeps only ~50 genre labels. Moods, instruments, voice, applause/crowd, reverb and distortion are thrown away |
| MAEST | removed in December 2026, see [detailed-styles.md](detailed-styles.md) | 400 Discogs styles |
| CLAP | `classifier.worker.js`, `src/style/` | Audio embedding (512-d) compared with precomputed text embeddings (`npm run build:styles`) |
| Page | `src/App.jsx`, `src/components/*` | Stage, Controls, Scores, Harmony, JapanCard, SongCard; dark styling in `src/styles.css` |
| Output format | `toMusicFrame()` in `src/genre/scoring.js` | `MusicFrame` has genre only; `mood`, `instruments`, `features` are *planned* fields |
| Tests | `tests/*.test.js(x)` (Vitest), `tests/fixtures/synth.js` (tones) | Coverage gate 80% on the folders listed in `vite.config.js` |
| Accuracy data | `data/genre_testset/manifest.csv` | **Empty (header only).** No sound parameter has a measured accuracy yet |

## 4. Principles

1. **One parameter = one small pure extractor** (frame in → value out), plus one registry entry that describes it. No React in `src/sound/`. No mutation of shared data. Files under ~300 lines; functions under ~50.
2. **Compute shared work once per hop.** FFT, magnitude spectrum, mel/bark bands, chroma and level go in one `AnalysisFrame`; extractors only read it.
3. **Every value carries its description.** Unit, range, normalisation, rate, source, confidence, and its verification status (`unverified` → `tested` → `expert-checked`). The page renders from the registry, so a new parameter needs no UI code.
4. **Nothing is trusted until measured:** synthetic signals first, then datasets, then experts. The page always shows the status.
5. **Concert-proof.** Every accuracy test also runs on degraded audio (crowd noise, reverb, quiet input, clipping, phone-mic band limit).
6. **Stable values.** Smoothing must not drift a held note's pitch class or a held chord. Use hysteresis like `src/ui/stabilize.js`, not slow averages, for categories.
7. **On the device, within budget** (§11). Heavy work goes to workers; the main thread stays smooth.
8. **Privacy.** Audio stays on the device. No recordings are stored by the app unless the user starts a recording. Expert review files hold no personal data (§10).

## 5. Architecture

```
capture worklet (2048-sample blocks, all channels)
   │
   ├── main thread: mono mix, level ─► existing harmony tracker (beats, chords, key) ─┐
   │                                                                                  │
   └── lens worker (src/sound/lens.worker.js) receives the same chunks (transferable) │
          │  keeps stereo for space.* when the input has 2 channels                   │
          ├── AnalysisFrame per hop (src/sound/frame.js): spectrum, bands, chroma, level
          ├── tier A extractors every hop (~21 ms): loudness, timbre, spectrum, pitch…
          ├── tier B extractors per ~0.5 s / per beat: tuning, key clarity, rhythm stats…
          └── note transcriber on 2 s windows with overlap (src/sound/notes/): note events
                                                                                      │
   model workers (existing): AST heads (moods, instruments, voice, context), MAEST, CLAP descriptors
                                                                                      │
              lens engine (src/sound/lensEngine.js) merges everything ─► LensFrame ◄──┘
                                                                                      │
        useSoundLens() hook ─► SeeSound page: Sound inspector drawer (all parameters, live)
                                sound-lab.html: expert review, reference clips, recorder
                                scripts/eval-sound.js: accuracy reports (Node, no browser)
```

### 5.1 Files to create

```
src/sound/
  registry.js            PARAMETERS: frozen list of parameter descriptions (§6.1); lookup helpers
  frame.js               buildAnalysisFrame(samples, sampleRate, cache) → AnalysisFrame (shared FFT/bands/chroma)
  dsp/                   small shared maths: kWeighting.js (BS.1770 filters), bands.js (mel/bark/octave), hpss.js, yin.js
  extractors/
    level.js             level.rms, level.loudnessMomentary/ShortTerm, level.accent, level.dynamics
    timbre.js            timbre.spectralCentroid, .harmonicity, .percussiveLoudness, .richness, .flatness, .rolloff, .bands, .attack, .mfcc
    pitch.js             pitch.melody (+ voicing), pitch.height, pitch.contour, pitch.bass
    tuning.js            tuning.offsetCents
    harmony.js           harmony.keyClarity, .mode, .intervals, .consonance, .tension, .changeRate (wraps the existing tracker's chord/key)
    rhythm.js            rhythm.onsetRate, .pulseClarity, .beatStrength, .syncopation (beat/tempo come from the tracker)
    space.js             space.pan, space.width (stereo only)
    semantic.js          maps AST/MAEST/CLAP worker outputs → mood.*, instrument.*, voice.*, context.*, descriptor.*, affect.*
  notes/
    transcriber.js       adapter around the chosen note model (§7.1): window in → raw note activations out
    noteTracker.js       turns activations into NoteEvents (onset/offset, hysteresis, IDs that persist)
    spelling.js          spellNote(midi, keyContext, direction) → { letter: 'C♯4', fixedDo: 'ド♯4', movableDo: … }
  lensEngine.js          createLensEngine(config) → { push(chunk), receiveModel(result), frame(t) }: composes the above
  lensFrame.js           toLensFrame(t, values, events) and a validator
  lens.worker.js         runs lensEngine off the main thread
  eval/                  synthetic.js (signal generators), degrade.js, metrics/*.js (per parameter type), runEval.js, report.js
src/hooks/useSoundLens.js        connects the engine/worker to React (does not grow useGenreListener; share the chunk callback)
src/components/inspector/        SoundInspector.jsx (drawer), ParamRow.jsx, NoteRoll.jsx, ChordKeyStrip.jsx, ReviewControls.jsx
src/sound-lab/ + sound-lab.html  expert review page (§10), reference clips, recorder, review export
scripts/eval-sound.js            npm run eval:sound -- --suite synthetic|<manifest> [--degrade all] [--out dir]
data/sound_testset/              README.md (format, licences), manifest.csv (no audio in git)
eval/sound_bench/                Python (uv, like eval/vision_bench on the vision branch): render the MIDI reference corpus, train the valence/arousal head
```

### 5.2 Data formats

**Parameter description** (`src/sound/registry.js`):

```js
{
  id: 'timbre.spectralCentroid',
  group: 'timbre',                       // notes | pitch | harmony | timbre | level | rhythm | emotion | space | style | context
  label: 'Brightness (spectral centroid)',
  explain: 'Where the "centre of mass" of the sound's frequencies is. Higher = brighter, thinner sound.',  // shown to experts
  unit: 'Hz',
  kind: 'scalar',                        // scalar | vector | category | events
  range: [50, 10000], scale: 'log',      // used to make the 0–1 value
  rate: 'hop',                           // hop | beat | 0.5s | model
  source: 'dsp',                         // dsp | tracker | notes | ast | maest | clap | affect-head
  inducer: ['timbre'],                   // research inducer family (pitch | tonality | timbre | style | emotion | motion | space)
  visual: ['saturation', 'shape'],       // research-suggested visual targets (for the mapping team; not used here)
  priority: 'P0',
  verification: { status: 'unverified', checks: [] },  // filled by eval and expert review (§9, §10)
  research: ['Reuter et al. 2025'],
}
```

**LensFrame** (new; agree with the team before changing `MusicFrame`, per the README):

```js
{
  t: 18342.5,                            // ms, performance.now(): same clock as MusicFrame and SceneFrame
  params: {
    'level.loudnessShortTerm': { raw: -18.2, value: 0.71, conf: 1 },
    'timbre.spectralCentroid': { raw: 2140,  value: 0.48, conf: 1 },
    'pitch.melody':            { raw: 220.0, value: 0.37, conf: 0.82 },   // conf = voicing probability
    'harmony.chord':           { raw: { root: 0, quality: 'maj7', bass: 4 }, value: null, conf: 0.74 },
    'mood.happy':              { raw: 0.64,  value: 0.64, conf: 0.6 },
  },
  notes: [ /* NoteEvents active now or ended in the last second */ ],
}
```

**NoteEvent:**

```js
{
  id: 'n1842',                           // stable while the note sounds
  t0: 18200.0, t1: null,                 // ms; t1 null while sounding
  midi: 61, cents: -4,                   // nearest MIDI note and deviation after tuning correction
  pitchClass: 1, octave: 4,
  name: { letter: 'C♯4', fixedDo: 'ド♯4', fixedDoLatin: 'Do♯4', movableDo: 'Di' },  // spelled from the key (§7.2)
  velocity: 0.62,                        // 0–1, from loudness at onset
  instrument: null,                      // filled later if a per-note instrument guess exists
  conf: 0.88,
}
```

**`MusicFrame` bridge:** `toMusicFrame` can fill its planned `mood`, `instruments` and `features` fields from `LensFrame`, without breaking current consumers.

## 6. Parameter catalogue (authoritative list)

Legend:
- **Status:** ✅ exists · 🟡 partly exists · ⬜ new.
- **Tier:** A = every hop (~21 ms) · B = every ~0.5 s or per beat · C = model, every few seconds.
- **Priority:** P0 first, then P1, then P2.

Each row needs its full definition of done (§13).

### 6.1 Notes and pitch: hue (pitch class), lightness (height)

| id | Plain meaning (for experts) | Method | Tier | Status | Pri | Accuracy target (clean / concert) |
|---|---|---|---|---|---|---|
| `notes.events` | Every note played: when, which, how loud, how long | Polyphonic transcriber (§7.1) + note tracker | A/B | ⬜ | P0 | note F1 (onset ±50 ms, pitch ±50 cents) ≥ 0.80 on the MIDI corpus / ≥ 0.60 at 10 dB crowd SNR; ≥ 0.70 on GuitarSet |
| `notes.name` | The note's name, spelled for the key (C♯ vs D♭), in letters and do-re-mi | Line-of-fifths spelling (§7.2) | B | ⬜ | P0 | ≥ 95% correct spelling on the MIDI corpus (where spelling is known from the MusicXML/MIDI key) |
| `pitch.classes[12]` | How strongly each of the 12 notes sounds now | Existing chroma, tuning-corrected | A | 🟡 | P0 | synthetic: correct top class for single tones 100%, triads ≥ 95% |
| `pitch.height` | How high or low the music sits (register) | Loudness-weighted mean MIDI of active notes; fallback spectral pitch centroid | B | ⬜ | P0 | ±1 semitone vs MIDI ground truth |
| `pitch.melody` | The main melody note and whether a melody is present | pYIN-style (YIN + HMM voicing) on the dominant source; or the highest salient note from the transcriber | A | ⬜ | P0 | raw pitch accuracy ≥ 0.85, voicing recall ≥ 0.85 at ≤ 0.15 false alarm (MDB-stem-synth) |
| `tuning.offsetCents` | How far the band tunes from A = 440 Hz | Circular mean of cents deviations of confident peaks/notes over 20–30 s | B | ⬜ | P0 | ±3 cents on detuned synthetic (A = 432/435/442/446) |
| `pitch.contour` | Is the melody going up or down, and how fast | Slope of melody pitch over 1–2 s (semitones/s) | B | ⬜ | P1 | sign correct ≥ 95% on synthetic scales |
| `pitch.bass` | The lowest important note | Lowest confident note / low-band chroma | B | ⬜ | P1 | ≥ 85% vs MIDI bass track |
| `pitch.vibrato` | Vibrato speed and depth | Modulation of the melody pitch, 4–8 Hz | B | ⬜ | P2 | rate ±0.3 Hz, depth ±10 cents on synthetic FM |

### 6.2 Harmony and tonality: overall hue, colour mixing

| id | Plain meaning | Method | Tier | Status | Pri | Accuracy target |
|---|---|---|---|---|---|---|
| `harmony.key` | The key (e.g. A minor) | Existing K–S, plus Temperley and Albrecht–Shanahan profiles; pick by eval | B | 🟡 | P0 | MIREX key score ≥ 0.75 (GiantSteps Key), ≥ 0.85 on the MIDI corpus |
| `harmony.keyClarity` | How clearly one key is established | Best correlation and its gap to the second best | B | ⬜ | P0 | rank correlation with expert ratings (§10) |
| `harmony.mode` | Major ↔ minor feel (−1…1) | Major vs minor profile correlation balance | B | ⬜ | P0 | sign agrees with the annotated mode ≥ 90% |
| `harmony.chord` | The chord now, incl. 7ths, sus, dim, aug, power chords and bass note | Templates (maj, min, 7, maj7, m7, dim, aug, sus2, sus4, 5) on tuning-corrected chroma + bass chroma + HMM/Viterbi smoothing | B | 🟡 | P0 | mir_eval WCSR: majmin ≥ 0.80, sevenths ≥ 0.60 (MIDI corpus); ≥ 0.70 majmin on GuitarSet |
| `harmony.intervals` | Which intervals sound together now | From active notes (pairwise pitch-class intervals, weighted) | B | ⬜ | P1 | exact on synthetic dyads |
| `harmony.consonance` | Smooth ↔ rough harmony | Sensory dissonance (Sethares/Plomp–Levelt) from spectral peaks | B | ⬜ | P1 | ranks synthetic dyads unison > octave > fifth > … > minor second |
| `harmony.tension` | How far the harmony is from "home" | Tonal-interval-space distance of chord to key | B | ⬜ | P1 | V7 > I; tritone substitution > V7 on synthetic cadences |
| `harmony.changeRate` | Chords per second | From chord changes | B | ⬜ | P1 | ±10% vs ground truth |

### 6.3 Timbre: saturation, shape, texture

| id | Plain meaning | Method | Tier | Status | Pri | Accuracy target |
|---|---|---|---|---|---|---|
| `timbre.spectralCentroid` | Brightness of the sound | Magnitude-weighted mean frequency, 50 Hz–10 kHz, log scale | A | ⬜ | P0 | ±2% vs librosa/Essentia reference on fixed clips |
| `timbre.harmonicity` | Tonal (clean pitch) ↔ noisy | Harmonic-to-noise ratio from normalised autocorrelation peak (dB), plus the fraction of energy on harmonics of the detected f0 | A | ⬜ | P0 | sine > sawtooth > piano > snare > white noise (ordering); ±1 dB vs reference HNR on synthetic |
| `timbre.percussiveLoudness` | How loud the hits/drums are | HPSS by median filtering (≈0.2 s × ≈500 Hz kernels) → loudness of the percussive part | B | ⬜ | P0 | ≥ 0.9 correlation with the true drum-stem loudness on the MIDI corpus |
| `timbre.richness` | How many overtones (rich ↔ pure) | Count of harmonics within 40 dB of the strongest, plus tristimulus (T1, T2, T3) | A | ⬜ | P0 | exact harmonic count on synthetic additive tones |
| `instrument.*` | Which instruments are playing, how strongly | AST instrument labels (already computed) | C | ⬜ | P0 | per-label ROC-AUC ≥ 0.80 (OpenMIC-2018 overlapping classes) |
| `timbre.flatness` | Noise-like ↔ tonal | Spectral flatness | A | ⬜ | P1 | white noise ≈ 1, sine ≈ 0 (±0.02) |
| `timbre.rolloff` | Where 85% of the energy lies | Rolloff | A | ⬜ | P1 | ±2% vs reference |
| `timbre.bands[7]` | Energy in sub-bass, bass, low-mid, mid, high-mid, presence, air | Octave-band energies (dB) | A | ⬜ | P1 | ±0.5 dB on synthetic band sines |
| `timbre.attack` | Sharp ↔ soft note starts | Log attack time at onsets | B | ⬜ | P1 | ±10% on synthetic envelopes |
| `timbre.mfcc[13]` | Timbre fingerprint | MFCC from mel bands | A | ⬜ | P1 | ≥ 0.99 correlation with librosa on fixed clips |
| `timbre.distortion` | Gritty/distorted ↔ clean | AST "Distortion" + high-band flatness | C/A | ⬜ | P1 | clean vs distorted pairs ≥ 90% |
| `timbre.roughness`, `timbre.sharpness` | Psychoacoustic roughness, sharpness | Daniel–Weber roughness; Aures/DIN 45692 sharpness from bark bands | B | ⬜ | P2 | DIN 45692 reference (1 acum) ±5% |

### 6.4 Loudness and dynamics: brightness, size

| id | Plain meaning | Method | Tier | Status | Pri | Accuracy target |
|---|---|---|---|---|---|---|
| `level.rms` | Raw level (dBFS) | Existing RMS | A | ✅ | P0 | ±0.1 dB synthetic |
| `level.loudnessMomentary` / `level.loudnessShortTerm` | How loud it feels (0.4 s / 3 s) | ITU-R BS.1770-4 K-weighting, LUFS (relative: a mic isn't calibrated) | A | ⬜ | P0 | EBU Tech 3341 signals ±0.1 LU |
| `level.accent` | Sudden jump in loudness | Positive derivative of momentary loudness, peak-picked | A | ⬜ | P0 | ≥ 95% of synthetic steps ≥ 6 dB found within 30 ms |
| `level.dynamics` | How much the loudness swings | Loudness range (EBU Tech 3342) over ~10 s; crest factor | B | ⬜ | P1 | EBU 3342 signals ±1 LU |

### 6.5 Rhythm and motion: movement of forms

| id | Plain meaning | Method | Tier | Status | Pri | Accuracy target |
|---|---|---|---|---|---|---|
| `rhythm.beat`, `rhythm.tempo` | Beat moments, BPM | Existing tracker; fix half/double-time by checking metrical levels and a tempo prior | B | ✅ (unmeasured) | P0 | tempo Acc1 ≥ 0.75, Acc2 ≥ 0.92; beat F1 (±70 ms) ≥ 0.80 (Ballroom, GTZAN-Rhythm) |
| `rhythm.onsetRate` | How busy (events per second) | Onset peaks per second over 2 s | B | ⬜ | P0 | ±10% on synthetic click trains |
| `rhythm.pulseClarity` | How clear the beat is | Normalised autocorrelation peak at the tempo period | B | ⬜ | P1 | clicks > drums > ambient pad (ordering) |
| `rhythm.beatStrength` | How hard each beat hits | Onset strength at beat times | B | ⬜ | P1 | correlation ≥ 0.9 with synthetic accent levels |
| `rhythm.syncopation` | Off-beat feel | Off-grid vs on-grid onset energy ratio | B | ⬜ | P1 | straight < syncopated on synthetic patterns |
| `rhythm.meter` | 3/4 vs 4/4 | Bar-level autocorrelation | B | ⬜ | P2 | ≥ 85% on Ballroom waltz vs others |

### 6.6 Emotion: the non-synesthete ("everyone") lens

| id | Plain meaning | Method | Tier | Status | Pri | Accuracy target |
|---|---|---|---|---|---|---|
| `mood.*` (happy, sad, tender, exciting, angry, scary, funny) | Mood of the music | AST labels (already computed) | C | ⬜ | P0 | ROC-AUC ≥ 0.75 on the MTG-Jamendo mood subset where the labels map |
| `affect.valence`, `affect.arousal` | Negative ↔ positive; calm ↔ energetic | Tiny regressor (linear/MLP) on CLAP embeddings, trained in Python on DEAM/PMEmo, weights exported as JSON | C | ⬜ | P1 | Pearson r ≥ 0.6 (valence), ≥ 0.75 (arousal) on a held-out split |
| `descriptor.*` | Words like warm, bright, dark, dreamy, aggressive, smooth, metallic, airy | CLAP audio vs precomputed text embeddings of a word list | C | ⬜ | P1 | none yet: expert/synesthete ratings only (stays `unverified` until §10) |

### 6.7 Space: where forms appear (projector view)

| id | Plain meaning | Method | Tier | Status | Pri | Accuracy target |
|---|---|---|---|---|---|---|
| `space.pan` | Left ↔ right position of the main energy | Inter-channel level difference per band, energy-weighted | A | ⬜ | P1 | ±0.05 on synthetic panned noise (stereo inputs/files only) |
| `space.width` | Narrow ↔ wide stereo | 1 − inter-channel correlation | A | ⬜ | P1 | mono 0, decorrelated 1 (±0.05) |
| `space.reverb` | Dry ↔ roomy | AST "Reverberation" + decay-time estimate | C/B | ⬜ | P2 | ordering on synthetic RIRs with known RT60 |

### 6.8 Style, voice and context

| id | Plain meaning | Method | Tier | Status | Pri | Accuracy target |
|---|---|---|---|---|---|---|
| `style.genre`, `style.detail` | Genre family, detailed style | Existing AST/MAEST | C | ✅ (unmeasured) | P0 | top-1 family accuracy reported on GTZAN/FMA-small + own concert clips, with confusion matrix |
| `voice.*` (singing, male, female, child, choir, rap, speech, humming) | Who is singing, if anyone | AST labels | C | ⬜ | P0 | vocal presence F1 ≥ 0.85 (MedleyDB/Jamendo VAD) |
| `context.*` (applause, cheering, crowd, silence, speech between songs) | What else is heard | AST labels | C | ⬜ | P1 | ≥ 0.80 AUC on own concert clips (data teammate) |
| `sound.event.*` | Non-music sounds (everyday sounds also trigger some synesthetes) | Top AST non-music labels | C | ⬜ | P2 | AudioSet eval subset AUC |
| `structure.novelty` | "Something just changed" | Self-similarity novelty on MFCC + chroma (10–30 s) | B | ⬜ | P1 | boundary hit rate ±3 s ≥ 0.5 (Harmonix/SALAMI) |
| `structure.energyTrend` | Building up ↔ breaking down | Slope of loudness, onset rate and centroid over ~8 s | B | ⬜ | P1 | sign correct on annotated EDM build-ups |

## 7. Hard parts: how to do them right

### 7.1 Polyphonic notes (`notes.events`)

- **Candidates, in order:**
  - **Spotify Basic Pitch.** Polyphonic, instrument-agnostic notes with onsets and pitch bends, small. Apache-2.0. Has a TF.js package; an ONNX export also exists in its Python package. Prefer ONNX on the existing onnxruntime-web so TF.js isn't added.
  - Fallback: chroma-peak + onset based note detection (cheap, less accurate).
  - Comparison only: Essentia.js melody (AGPL).
  - **Verify licences and current package names before adopting.**
- Run on 2 s windows hopped by 1 s, in the lens worker. Stitch notes across windows by (midi, onset ±50 ms). Measure the latency: notes will appear ~1–2 s late. Acceptable for the inspector; the lens can later use chroma for instant colour and notes for confirmed detail.
- Apply the tuning offset before rounding to MIDI.
- **Note tracker:** onset when activation > on-threshold; offset when < off-threshold for ≥ 60 ms (hysteresis); minimum note length 50 ms; IDs persist across windows.
- **Tests:**
  - synthetic: single notes, chords, arpeggios, sustained notes, repeated notes, detuned tones, using generated additive tones in Node;
  - corpus: the rendered MIDI corpus (§9.2);
  - real: GuitarSet (CC BY 4.0) and MAESTRO (CC BY-NC-SA 4.0, non-commercial OK).
- **Metrics:** mir_eval-style note precision/recall/F1 (with and without offsets).

### 7.2 Note spelling (`notes.name`)

- Line-of-fifths spelling: pick the spelling closest to the current key's centre on the line of fifths. Break ties by melodic direction: rising chromatic notes are spelled sharp, falling ones flat. See Temperley's line-of-fifths, or Meredith's ps13.
- **Outputs:**
  - letter names with ♯/♭ and octave (scientific pitch, C4 = middle C);
  - fixed-do in Japanese (ド レ ミ ファ ソ ラ シ) and Latin (Do Re Mi Fa Sol La Si);
  - movable-do relative to the key (Do Di Re Ri Mi Fa Fi Sol Si La Li Ti with flat forms Ra Me Se Le Te).
- When no key is established (low key clarity), fall back to sharps and mark `conf` low.
- **Tests:** every key × every chromatic note, ascending and descending; corpus pieces with known spellings.

### 7.3 Tuning (`tuning.offsetCents`)

- Collect confident spectral peaks (or note pitches) for 20–30 s.
- Take the circular mean of their deviation from the 12-TET grid (mod 100 cents).
- Hold the value with hysteresis, since bands don't retune mid-song.
- Feed it to the chroma (shift the bin map) and to note rounding.
- **Tests:** synthetic tunings at A = 415, 432, 435, 440, 442, 446; mixed sources.

### 7.4 Timbre trio (Reuter et al. 2025)

- **Centroid:** magnitude spectrum of a 2048-sample Hann window at the native rate; ignore bins below 20 Hz; report Hz and log-normalised 0–1 (50 Hz–10 kHz).
- **Harmonicity:** use YIN/autocorrelation f0 (60–2000 Hz). Compute HNR = 10·log10(r/(1−r)) from the normalised autocorrelation peak r, plus the harmonic-energy fraction (energy within ±3% of k·f0, k ≤ 20). Report both; the 0–1 value maps HNR −5…30 dB.
- **Percussive loudness:** keep a rolling magnitude spectrogram of ~0.4 s. Split it with median filtering: horizontal (time) median = harmonic, vertical (frequency) median = percussive. Use soft masks, then K-weighted loudness of the percussive part, in LUFS relative to the total.
- Compare all three with librosa/Essentia on fixed clips (Python bench), and test them on Reuter-style stimuli: loudness-matched tones with partials removed should show richness ↓ and centroid shifts.

### 7.5 Loudness (BS.1770-4)

- Two-stage K-weighting biquads: the high-shelf pre-filter and the RLB high-pass. Coefficients are recomputed for the actual sample rate; don't hard-code the 48 kHz table.
- Mean square over 400 ms (momentary) and 3 s (short-term), hopped at 100 ms.
- LUFS = −0.691 + 10·log10(Σ channel-weighted ms).
- Validate with **EBU Tech 3341** cases 1–7 and **Tech 3342** for loudness range (LRA). These are free test signals (download to the shared drive) or can be generated in code where the spec defines them.

### 7.6 Chords beyond triads

- Templates over 12 roots × 10 qualities, with a separate bass chroma (55–250 Hz) to detect inversions and slash chords.
- Smooth over time with a simple HMM/Viterbi in a ~1 s window, with a self-transition bias, to stop flicker.
- Map outputs to mir_eval chord labels (`C:maj7/3`).
- Evaluate majmin, sevenths and bass-inversion scores.

### 7.7 Tempo octave errors

- The current tracker can lock to half or double time. Score the 3 candidate periods (T/2, T, 2T) by:
  - onset strength on each grid;
  - a log-Gaussian tempo prior centred ~120 BPM;
  - consistency with the beat strength pattern.
- Report the chosen level and the alternative (`rhythm.tempo.raw.alternatives`) so experts can see it.

## 8. Showing it: the Sound inspector (SeeSound page) and the review lab

### 8.1 Sound inspector (inside the SeeSound page)

- A drawer opened by a "Sound details" button in the panel. It stays out of the way of the normal view and is collapsed by default.
- Rendered entirely from the registry: groups (Notes, Pitch, Harmony, Timbre, Loudness, Rhythm, Emotion, Space, Style/Voice/Context) as collapsible sections.
- **Each parameter row shows:**
  - the label, and the plain explanation on hover/expand;
  - the live value with unit;
  - the 0–1 bar;
  - a 10 s sparkline;
  - confidence;
  - a verification badge (`unverified` / `tested: <metric> <value>` / `expert-checked: <agreement>%`);
  - a "?" that opens the method and the research reason.
- **Special views:**
  - **Note roll:** the last 10 s of notes as a piano roll, each labelled with its spelled name. A toggle switches the names between C♯ / ド♯ / Do♯ / movable-do.
  - **Chord and key strip:** chords per beat with key and key clarity.
  - **Timbre panel:** centroid, harmonicity, percussive loudness and richness together.
  - **Emotion panel:** a valence × arousal point with its trail.
- **Freeze button:** pause the display and inspect exact values at one moment, without stopping the audio.
- **Performance:** render at most 15 times per second; rows outside the viewport don't update.
- **Accessibility:** values readable as text; colour is never the only signal; keyboard-navigable sections.

### 8.2 Sound review lab (`/sound-lab.html`, for experts)

- **Sources:** the mic, an audio file, or **reference clips** (generated in the page or from the MIDI corpus) whose correct answers are known and shown next to the measured values, with a ✓/✗ per row.
- **Review mode:**
  - Pick the reviewer role: musician, theory teacher, audio engineer, synesthete, other. **No names or contact details.**
  - Per parameter row: **Correct / Wrong / Not sure** plus an optional correction (for example "it's D minor, not F major") and a comment. Each verdict stores the time, the clip id, the shown value and the parameter id.
  - A "Mark moment" hotkey freezes all rows, so a reviewer can judge one instant across many parameters.
- **Export/import:** `seesound-review-<date>.json` (format in §10.3). `npm run eval:sound -- --reviews <dir>` merges review files into the accuracy report: agreement % per parameter and per role.
- **Recorder:** record the LensFrame stream (not audio) of a session to JSON/CSV for the mapping research. Optionally, with explicit user action, record the audio too, saved locally only.

## 9. Accuracy measurement

### 9.1 Harness

- `src/sound/eval/` + `scripts/eval-sound.js`. Runs in Node with no browser: decode files with the existing `src/audio/decode.js` path or a Node equivalent. It feeds the same `lensEngine` the page uses, chunk by chunk, at real block sizes (2048).
- **Suites:** `synthetic` (no downloads, runs in CI and `npm test`); `corpus` (rendered MIDI); one suite per dataset (manifest-driven).
- **Degradations** (`degrade.js`, deterministic with a seed):
  - crowd/babble noise at SNR 20/10/5 dB (pink-noise babble when no crowd recording is available);
  - reverb (synthetic exponential-decay impulse responses with RT60 0.6/1.5/3 s);
  - gain −30/−50 dB;
  - hard clipping at −1 dBFS after +12 dB;
  - phone band limit (100 Hz–8 kHz plus light compression).
- **Report** (`eval/sound/<date>/report.md` + `report.json`):
  - one table of all parameters: metric, clean, each degradation, CPU cost, status;
  - per-parameter details with **error causes**:
    - notes: missed onset / octave error / wrong pitch class / tuning error;
    - chords: chroma wrong / template wrong / smoothing lag;
    - tempo: half/double / unrelated;
    - key: relative / dominant / parallel / other;
  - the registry's `verification` updated from the report: a script writes `src/sound/verification.json`, which the registry merges.

### 9.2 Reference corpus (perfect ground truth): `eval/sound_bench/`

- Render MIDI files to audio with FluidSynth and free General MIDI SoundFonts (e.g. GeneralUser GS or FluidR3_GM; check licences). Use several instruments per piece, so the same notes come in different timbres.
- **Sources:** hand-made test pieces (scales, chords in all keys, cadences, arpeggios, tempo ramps, detuned versions) plus a sample of the Lakh MIDI dataset (research use).
- **Ground truth from the MIDI:** notes, chords (from simultaneities), key (from the key-signature meta event or the annotated key), tempo/beats, instrument per track, and the drum-stem loudness (rendered separately).
- The audio stays on the shared drive. Only the scripts and manifests go in git.

### 9.3 Real datasets (shared drive only; record source and licence in `data/sound_testset/manifest.csv`)

| Parameter | Datasets |
|---|---|
| Notes | GuitarSet (CC BY 4.0), MAESTRO (CC BY-NC-SA 4.0) |
| Melody pitch | MDB-stem-synth, MIR-1K |
| Key | GiantSteps Key, GTZAN key annotations |
| Chords | GuitarSet chords, Isophonics annotations (audio must be owned) |
| Tempo and beats | Ballroom, GTZAN-Rhythm |
| Loudness | EBU Tech 3341/3342 signals |
| Instruments | OpenMIC-2018 (CC BY) |
| Moods | MTG-Jamendo (CC) |
| Valence/arousal | DEAM, PMEmo |
| Voice | MedleyDB / Jamendo VAD |
| Structure | Harmonix Set |
| Concert conditions | Own concert clips (`data/concert_sources.csv`) |

### 9.4 Unit tests (every `npm test`)

- Extend `tests/fixtures/synth.js`:
  - additive tones with chosen partials and amplitudes;
  - detuned tones;
  - chords;
  - noise: white, pink, band-limited;
  - click trains with accents;
  - AM/FM signals;
  - envelope shapes;
  - stereo pan/decorrelation;
  - BS.1770 sine checks (a 1 kHz sine at −23 dBFS gives about −23 LUFS momentary, within tolerance).
- Each extractor has tests for normal values, edge cases (silence, DC, clipping, NaN guards) and its synthetic accuracy target from §6.

## 10. Expert review protocol

### 10.1 Who

| Expert | Checks |
|---|---|
| Musician, ideally with absolute pitch | Notes, spellings, octaves, tuning |
| Music-theory teacher | Key, mode, chords, tension, intervals |
| Audio engineer | Loudness, dynamics, timbre, space |
| Chromesthetes | Which parameters change their colours; stability |

Aim for at least 2 per role.

### 10.2 How

- **About 30 minutes per session**, in the review lab with headphones.
- **Part A, reference clips** (5 min): play the known-answer clips. The expert confirms that the display and labels make sense and flags confusing explanations.
- **Part B, real music** (15 min): 6 excerpts of 30 s across genres, plus 1 live/concert recording. The expert uses "Mark moment" at least 3 times per excerpt and judges every row in their area.
- **Part C** (10 min, synesthetes only): for each excerpt, which parameters seemed to drive what they see (hue, lightness, saturation, shape, texture, movement, location). Then a consistency check: the same 6 short sounds twice, in random order, choosing colours with a picker (Synesthesia Battery style). This feeds the mapping work, not the accuracy score.
- Get consent first (README rule). Store no names, voices or video. Store the role only.

### 10.3 Review file format

```json
{ "version": 1, "app": "seesound", "role": "theory-teacher", "date": "2026-12-20",
  "verdicts": [ { "clip": "corpus/cadence-Dmin-piano", "t": 12.4, "param": "harmony.chord",
                  "shown": "F:maj", "verdict": "wrong", "correction": "D:min7", "comment": "" } ] }
```

### 10.4 Use of results

- Agreement % per parameter goes into the report and the registry badge.
- Wrong verdicts with corrections become new test cases (regression clips).
- A parameter is `expert-checked` when ≥ 2 experts in its role reviewed it with ≥ 80% agreement.

## 11. Performance budget

| Where | Budget (mid-range laptop / mid-range phone) |
|---|---|
| Main thread per 2048-sample chunk | ≤ 2 ms / ≤ 5 ms (mono mix, level, existing tracker, posting to the worker) |
| Lens worker, tier A + B | ≤ 15% / ≤ 35% of one core |
| Note transcriber | ≤ 25% / ≤ 50% of one core; drop to every other window if over |
| Inspector rendering | ≤ 15 fps; ≤ 4 ms per render |

- The lab shows measured costs per extractor (µs per hop). The eval report lists them.
- **Degrade gracefully:** P2 extractors can be switched off, and the notes window rate halves under load.

## 12. Phases (each ends with all tests green, coverage ≥ 80%, build OK, and the status log updated)

| Phase | Work | Done when |
|---|---|---|
| **0 · Skeleton** | `registry.js`, `frame.js`, `lensFrame.js`, `lensEngine.js`, `lens.worker.js`, `useSoundLens`; port existing values (level, onset, tempo, beat, chord, key, chroma, genre) as registry entries; inspector drawer rendering from the registry; synthetic signal generators; `eval-sound` synthetic suite | Existing parameters show in the inspector with explanations and badges; synthetic suite runs in `npm test` |
| **1 · P0 DSP and free model outputs** | BS.1770 loudness + accent; timbre trio + richness; onset rate; tuning; AST heads (mood, instrument, voice) from the existing worker (extend `pickScores` to return the extra label sets); `degrade.js` | All rows show live; loudness passes EBU 3341; timbre trio matches the references; degradation table produced |
| **2 · Notes** | Transcriber adapter (Basic Pitch ONNX), note tracker, spelling (letters / fixed-do / movable-do), pitch height, note roll; MIDI reference corpus (Python bench) | Note F1 and spelling accuracy reported on the corpus, clean and concert |
| **3 · Harmony** | Extended chords + bass + HMM smoothing; key profiles + key clarity + mode; intervals; consonance; tension; change rate; chord/key strip | Chord WCSR and MIREX key score reported (corpus + GiantSteps/GuitarSet) |
| **4 · Review lab** | `sound-lab.html`: reference clips with known answers, review mode, export/import, recorder; `--reviews` merge in the report | A full expert session can be run and merged |
| **5 · Rhythm accuracy** | Tempo octave fix; beat F1; pulse clarity; beat strength; syncopation | Ballroom/GTZAN-Rhythm scores reported |
| **6 · Emotion** | Valence/arousal head (Python, DEAM/PMEmo → JSON weights); CLAP descriptor words; emotion panel | r reported on a held-out split |
| **7 · Remaining P1/P2** | Melody pitch + contour + vibrato, bass, flatness/rolloff/bands/MFCC/attack/distortion, roughness/sharpness, space (keep stereo), structure, sound events | Each with tests and a report row |
| **8 · Hand-off** | `LensFrame` agreed with the team; `MusicFrame` fields filled; accuracy + expert report delivered to the mapping work | Team sign-off |

## 13. Definition of done for every parameter

1. Registry entry complete (plain explanation, unit, range, rate, source, research reason).
2. Extractor implemented as a pure function, with unit tests (normal, edge, synthetic accuracy target).
3. Accuracy measured: at least the synthetic suite; a dataset or corpus for P0/P1; every degradation.
4. Visible in the inspector with its badge; works in the review lab.
5. CPU cost measured and within budget.
6. Status log updated; the docs mention anything surprising.

## 14. Risks and how to handle them

| Risk | Handling |
|---|---|
| Note transcription too slow on phones | Window rate halves under load; chroma gives instant pitch-class colour while notes give the detail |
| Concert noise ruins pitch-based parameters | Degradation results decide which parameters the lens trusts live; confidences gate them |
| Uncalibrated mic: loudness is relative | Report relative LUFS and document it; the session-relative normalisation is the 0–1 value |
| Spelling ambiguity in atonal or modulating music | Low `conf`; fall back to sharps; experts flag it |
| Dataset licences | Research-use datasets stay on the shared drive; record the licence per clip; nothing in git |
| AGPL libraries (Essentia.js) | Fine for this non-commercial project; prefer them as references in tests |
| `useGenreListener` growing further | New logic goes in `useSoundLens` + `src/sound/`; only a shared chunk callback is added |
| Format disagreement | `LensFrame` is additive; `MusicFrame` is unchanged until the team agrees |

## 15. Conventions for agents

- Read `README.md` (Contributing, data and privacy rules), `docs/chromesthesia-research.md` and this file first.
- Tests first (red → green → refactor). Coverage ≥ 80% (`npm run coverage`); add `src/sound/**` and `src/sound-lab/**` to the coverage list in `vite.config.js`.
- Small pure functions; no mutation; no React in `src/sound/`; files ≤ ~300 lines.
- Conventional Commits (`feat:`, `fix:`, `test:`, `docs:`). Work on `feat/sound-parameters` or branches from it. Never commit to `main`. Push only when the user asks.
- No audio, datasets, model weights or photos in git. No cloud services for audio without the team's consent.
- Windows dev machine: `python` is the Store stub, so use `uv` for Python, with the environment outside OneDrive (`UV_PROJECT_ENVIRONMENT=~/.seesound-sound-bench-venv`). On PowerShell, use `npm.cmd` if scripts are blocked.
- When unsure about a product decision (§16), ask the user. Don't guess formats the team must agree on.

## 16. Open decisions (ask the user / team)

1. Accept `LensFrame` as a new format next to `MusicFrame`?
2. Keep stereo through the worklet for files and stereo inputs (`space.*`)?
3. Target live device (phone model): sets the budget in §11.
4. OK to download the research datasets and SoundFonts to the shared drive?
5. Who owns the CLAP descriptor word list, and the expert recruitment?
6. Note names: fixed-do in katakana by default, or letters?

## 17. Status log (newest first)

- 2026-12-10 · Phase 7, smoothness bottlenecks, harmony/bass accuracy, and localhost full-file review hardening landed on `feat/sound-parameters`.
  - **Review & localhost file analysis:** Added `testImages/` to `.gitignore` per media-safety rules, added dependency-injected unit tests for `server/fileAnalysisPlugin.js` and `src/hooks/useFileAnalysis.js`, fixed stale-closure state updates and final-beat BPM fallback in `useFileBeat`, wired live playback cursor tracking (`Follow playback`) into `FileAnalysis.jsx`, and removed extra `setTimeout(0)` latency on already-due beats in `BeatPulse`.
  - **Smoothness & CPU budget:** Precomputed twiddle tables (`fftRotations`) and in-place onset scaling in main-thread `src/harmony/tracker.js`, replaced destructuring swaps and `Math.hypot` in `src/audio/fft.js`, replaced per-bin `Float64Array.sort()` with in-place quickselect median in `src/sound/dsp/hpss.js`, and memoized `ParamRow`. On the 140,360-hop synthetic run, shared main-thread tracker cost dropped from `1,164.7` to `139.7 µs/hop` (`~0.28 ms` per 2048-sample chunk, well within the `≤ 2 ms` budget), `timbre.percussiveLoudness` dropped from `937.2` to `242.0 µs/hop`, and total `lensEngine` cost dropped from `2,146.9` (`10.06%`) to `667.9 µs/hop` (`3.13%` of one core) even with all Phase 7 extractors active.
  - **Harmony & bass accuracy:** Zero-padded 2,640-sample active windowing (starting at 1,200 samples) and velocity-gated low-fundamental selection in `src/sound/harmony/spectrum.js` & `analysis.js` lifted clean generated `pitch.bass` agreement from `0.838` to `0.914` (graduating `pitch.bass` to `tested`), `majmin` WCSR from `0.811` to `0.898`, `sevenths` WCSR from `0.805` to `0.898`, and inversion agreement from `0.813` to `0.905` at `57.1 µs/hop` (`harmony total`). [Harmony report](../eval/sound/2026-12-10/harmony.md)
  - **Phase 7 remaining P1/P2 parameters:** Added `pitch.melody`, `pitch.contour`, `pitch.vibrato`, `timbre.flatness`, `timbre.rolloff`, `timbre.bands[7]`, `timbre.mfcc[13]`, `timbre.attack`, `timbre.distortion`, `timbre.roughness`, `timbre.sharpness`, `level.dynamics` (EBU Tech 3342 LRA + crest), `rhythm.meter` (3/4 vs 4/4), pre-mix stereo `space.pan` & `space.width`, `space.reverb`, `structure.novelty`, `structure.energyTrend`, MAEST `style.detail`, and AudioSet `context.*` & `sound.event.*` heads, with variable-length vector validation in `lensFrame.js`, inspector sections (`Space`, `Structure`, `Context & events`), and full English + Japanese i18n. All 18 new DSP parameters plus `rhythm.tempo` passed synthetic evaluation as `tested` (`level.dynamics` `0.000 LU`, `timbre.sharpness` `0.000` relative error vs 1 acum, `timbre.bands[7]` `0.029 dB`, `timbre.mfcc[13]` `1.000` r, `timbre.attack` `0.028`, `timbre.flatness` `0.009`, `pitch.melody` / `contour` / `vibrato` / `rhythm.meter` / `space.reverb` / `structure.novelty` / `energyTrend` `1.000`, `space.pan` `0.000`, `space.width` `0.002`). Real-recording validation for melody (MDB-stem-synth), meter (Ballroom), structure (Harmonix/SALAMI), and AudioSet context/event heads remains pending. [Synthetic report](../eval/sound/2026-12-10/report.md)

- 2026-12-09 · Phase 6 adds the Emotion group (`affect.valence`, `affect.arousal`, and the eight `descriptor.*` words: `warm`, `bright`, `dark`, `dreamy`, `aggressive`, `smooth`, `metallic`, `airy`). CLAP audio embeddings from `useGenreListener` feed the lens worker, descriptor text embeddings are precomputed offline in `src/sound/extractors/descriptorEmbeddings.json`, and `lensEngine` supports a fitted linear affect head with a silence-gated low-confidence fallback. Sound details adds an Emotion panel with a 2D valence × arousal plot, 10 s trail, quadrant label, and top CLAP descriptors.
  - Synthetic emotion probes passed all valence, arousal-ordering and silence-gating checks across Clean and all ten degradations (~3.68 µs/hop clean fallback, 50.3 µs/result descriptor scoring, 16.3 µs/result fitted-head inference). The stdlib Python ridge trainer (`eval/sound_bench/train_affect.py`) passed dual/primal equivalence, grouped split, and DEAM 1–9 CSV checks. Real DEAM/PMEmo held-out correlation, live browser CLAP verification, and expert/synesthete descriptor ratings remain pending, so `affect.*` and `descriptor.*` stay `unverified`. [Emotion report](../eval/sound/2026-12-09/emotion.md)

- 2026-12-09 · Phase 5 updates tempo selection with onset coverage, beat-grid occupancy, accent consistency and a tempo prior. The synthetic 180 BPM reference now reads about 180 BPM and shows about 90 BPM as an alternative. The inspector adds pulse clarity, beat strength and syncopation.
  - Generated clean tempo Acc1 and Acc2 were both 1.000, beat F1 was 0.953, and beat-strength correlation was 0.947 against isolated per-hit energy. At 3 s reverb, tempo Acc1 fell to 0.909 and the syncopation ordering reversed. Clean tracker cost was 706 µs per 2048-sample chunk, of which about 8 µs was tempo and grid scoring. Ballroom and GTZAN-Rhythm validation remain pending. [Rhythm report](../eval/sound/2026-12-09/rhythm.md)

- 2026-12-09 · Phase 4 adds the standalone **Sound review lab**. It uses the same local capture and inspector, checks generated references against known values, and supports marker freeze, role-only verdicts, import, export, and a consent-controlled LensFrame recorder with JSON and CSV downloads. Chromium verified reference checking, marking a moment, review export, CSV export, and reimporting the same review without double-counting it.
  - `npm run eval:sound -- --reviews <dir>` merges agreement per parameter and role into the synthetic report. “Not sure” stays visible and is excluded from the Correct/Wrong denominator. Imported counts represent anonymous sessions. An expert-checked badge still requires confirmed independent reviewers. Physical microphone capture and the live expert study remain unverified.

- 2026-12-09 · Phase 3 adds tuning-corrected extended chords and bass, key clarity and mode, intervals, consonance, tonal tension and chord-change rate. Sound details shows chords by beat with the key and its clarity. Chromium showed `Dm7`, `G7` and `Cmaj7/E` on the generated cadence.
  - The harmony evaluation covers ten degradations. All three key profiles tied on the generated major and minor cadences. Krumhansl–Schmuckler stays the default while real-recording validation is pending. The profile constants and tonal space follow the published sources. [Key profile table](https://tile.loc.gov/storage-services/master/gdc/gdcebookspublic/20/19/39/44/20/2019394420/2019394420.pdf#page=124) · [Tonal Interval Space](https://sites.google.com/site/tonalintervalspace/home)
  - Clean generated results were 0.820 major/minor WCSR, 0.807 sevenths WCSR, 0.815 inversion agreement and 1.000 key score. Bass reached 0.838 against a 0.850 threshold and remains unverified. Timing error was 9.1% for chord changes. Analysis averaged 372 µs per capture hop on the Node host. GuitarSet, GiantSteps and expert-rated key clarity remain pending. [Harmony report](../eval/sound/2026-12-09/harmony.md)

- 2026-12-09 · Phase 2 note transcription is implemented. The lens uses Spotify's ICASSP 2022 Basic Pitch ONNX export with an integrity-checked download and local inference. The note worker uses two-second windows, stitches a one-second segment from each overlapping window, and falls back to a lower-confidence spectral estimate if the model cannot load. Sustained overload halves the analysis cadence. Note events keep their IDs through window boundaries, apply the measured tuning to MIDI rounding, and use the key and melodic direction for note spelling. [Upstream model and licence](https://github.com/spotify/basic-pitch/tree/v0.4.0)
  - Sound details includes a ten-second note roll with letters and fixed-do katakana by default, selectable Latin and movable-do labels, and loudness-weighted pitch height. The production build was checked in Chromium with the generated C major reference. It displayed three continuous notes across windows, switched to ド4, ミ4 and ソ4, and kept the roll frozen with M.
  - Basic Pitch reached onset F1 **1.000** on the original generated score set, **1.000** at 10 dB crowd SNR and **0.800** at 3 s reverb. Clean onset-plus-offset F1 was **0.875**, spelling accuracy was **100% of matched notes** with the authored key supplied, and the clean pitch-height error was **0.234 semitones** across 14 probes. Reverb hurt offset matching much more than onset matching. The generated score evaluation exercises all ten degradations and measures transcription time and note latency for both paths. [Basic Pitch report](../eval/sound/2026-12-09/notes.md) · [Spectral fallback report](../eval/sound/2026-12-09/notes-spectral.md)
  - In Node, Basic Pitch took 56.5 ms per clean window with 1.20 s median note latency. The simulated phone-band input averaged 235.3 ms per window, equivalent to 27.4% of one core in that run and above the 25% laptop budget. These measurements exclude model loading and browser scheduling.
  - The evaluation uses eight original MIDI-note scores rendered as generated partials. The corpus bench exports Standard MIDI Files with authored key signatures and accepts a local FluidSynth and SoundFont for audio rendering. MIDI export and PCM ingestion were checked. The SoundFont rendering run, GuitarSet/MAESTRO accuracy and phone timing remain pending. Browser validation used generated reference playback. Next implementation phase is Phase 3 harmony, including extended chords, bass and key clarity. [Local MIDI bench](../eval/sound_bench/README.md)

- 2026-12-09 · Milestone 1 landed on `feat/sound-parameters`. The mono lens worker uses the existing capture chunks and publishes a separate `LensFrame`. The registry covers the existing tracker and genre values, new loudness, timbre, onset and tuning features, and AudioSet mood, instrument and voice scores. `MusicFrame` keeps its existing format.
  - The main page’s **Sound details** overview opens all nine groups with 101 parameters in a responsive grid. Live readings include confidence, verification, a ten-second history and freeze. Review adds role-only JSON export and five generated references that go through the AudioWorklet. Chromium desktop and narrow layouts were checked. The −23 LUFS reference read −22.99 LUFS and the 432 Hz tone read −31.62 cents. The M shortcut, role picker, verdict and download were exercised and the JSON was read back.
  - The synthetic run covered 77,242 hops and ten degradations. Clean results included 0.007 LU loudness error, 100% accent-step recall within 30 ms, exact additive harmonic counts, and 1.17 cents mean tuning error. The tracker chose about 90 BPM for the 180 BPM click track, leaving tempo unverified. One close C minor triad peak registered in the adjacent pitch class. Percussion stem-ratio correlation was 0.996 despite several dB of absolute offset at the lowest drum level. At 10 dB crowd SNR, exact harmonic-count accuracy fell to 0%. [Synthetic report](../eval/sound/2026-12-09/report.md) · [Case data](../eval/sound/2026-12-09/report.json)
  - The lens averaged 2.02 ms per 1024-sample hop in Node, about 9.49% of one core. The existing tracker averaged 2.19 ms per 2048-sample chunk in the same run, slightly above the 2 ms laptop budget before other main-thread work. Browser main-thread and render timing, and phone performance, remain unmeasured.
  - Tests cover generated mono equivalents of EBU Tech 3341 cases 1, 2, 9 and 12. Full EBU conformance, fixed external timbre comparisons, P0 corpus and annotated-data accuracy, expert agreement, physical microphone capture and live AST inference remain unverified. The evaluation uses generated signals only.
  - Phase 2 covers the Basic Pitch ONNX adapter, persistent note events, pitch height and a note roll with letter names and fixed-do katakana. Corpus decisions can follow the team's dataset and SoundFont approvals.

- 2026-12-09: plan rewritten in full detail from `docs/chromesthesia-research.md`. Priorities changed: per-note events with spelled names (letters / fixed-do / movable-do) and a tuning estimate became P0; Reuter et al.'s timbre features (centroid, harmonicity, percussive loudness, richness) became P0. Added the inspector, the review lab, the expert protocol and the MIDI reference corpus. **Nothing implemented yet.** Next: Phase 0.
- 2026-12-09: first plan draft. Vision prototype pushed to `feat/vision-test-build`.

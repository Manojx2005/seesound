# Sound lens plan: every measurable sound parameter, accurately

> Living plan for any agent (Claude, Gemini, Codex) or teammate continuing this work.
> **Update the Status log at the bottom when you finish a task.** Branch: `feat/sound-parameters` (from `main`).
> Related: the vision prototype is on branch `feat/vision-test-build` (paused). Project plan: `docs/plan.html`. Formats: README "The shared data formats".

## 1. Goal

The chromesthesia lens should recreate how people with chromesthesia see the world while hearing music. Before deciding *which colour goes with what* (that comes later, from synesthesia research and surveys), we need **as many sound parameters as possible, each measured accurately**, so they can be assigned visual values later.

Two deliverables:

1. **A parameter set.** Every parameter we can extract live (in the browser, on the device), each with a raw value, a 0–1 normalised value, a unit, an update rate and a confidence.
2. **Measured accuracy.** For every parameter, a test that says how right it is, on clean music *and* in concert conditions (crowd noise, reverb, a phone mic, quiet input), with failures traced to the step that caused them.

Out of scope here: the colour mapping itself (`mapping.json`, owned by the data/UI teammates), the renderer, and the camera.

## 2. Principles (same as the vision test build)

- **Small pure stages.** Each parameter is one extractor function: frame in, value out, no React, no mutation, unit-tested with synthetic signals (`tests/fixtures/synth.js`).
- **Compute shared things once.** One analysis frame per hop holds the spectrum, mel bands and chroma, and every extractor reads from it. Running 40 extractors must not mean 40 FFTs.
- **Every parameter is described, not just computed:** id, unit, range, how it's normalised, rate, source, cost, confidence. The lens and the future mapping read those descriptions, so a new parameter needs no UI changes.
- **Measured before trusted.** A parameter without an accuracy test is marked `unverified` in its description, and the lab shows that.
- **Concert-proof.** Every accuracy test also runs on degraded audio (crowd noise, reverb, low level, clipping).
- **Budget.** Everything live must fit a phone. Cheap features run every hop (~21 ms); heavier ones per beat or per second; models every few seconds. CPU cost is measured per extractor.

## 3. What exists today (read the code, don't trust this list blindly)

| Area | Where | Gives | Accuracy measured? |
|---|---|---|---|
| Capture, mono mix, loudness boost | `public/capture-worklet.js`, `src/audio/` | level (dBFS), gain applied | no |
| Onsets, tempo, beat phase | `src/rhythm/`, `src/harmony/tracker.js` | onset strength, BPM (60–180), beat events | no |
| Chroma, chord, key | `src/harmony/` | 12-bin chroma, major/minor triad per beat, key (Krumhansl–Schmuckler) | no |
| AST (AudioSet, 527 labels) | `src/model/classifier.worker.js`, `src/genre/` | **only ~50 genre labels are kept**; moods, instruments, voice and crowd labels are thrown away | no (genre test set is an empty header) |
| MAEST (400 Discogs styles) | `src/model/deep.worker.js`, `src/maest/` | styles every ~10–15 s | no |
| CLAP audio embedding | `src/model/classifier.worker.js`, `src/style/` | Japanese-style scores via text embeddings | no |
| Output format | `toMusicFrame()` in `src/genre/scoring.js` | `MusicFrame` (genre only; `mood`, `instruments`, `features` are *planned* fields) | n/a |

AST labels already computed but discarded include:
- **Moods:** Happy, Funny, Sad, Tender, Exciting, Angry, Scary music.
- **Voice:** Singing, Male/Female/Child singing, Choir, Rapping, Humming, Whistling, Beatboxing.
- **Instruments:** Electric/Bass/Acoustic guitar, Piano, Organ, Synthesizer, Drum kit, Drum machine, Violin, Cello, Saxophone, Trumpet, Flute…
- **Context:** Applause, Cheering, Crowd, Reverberation, Echo, Distortion, Noise, Silence.

Using them costs nothing extra.

## 4. Architecture to build

```
capture worklet ─► analysis frame per hop (spectrum, mel, chroma, level: computed ONCE)
                     │
                     ├─► tier A extractors, every hop (~21 ms): level, spectral shape, pitch…
                     ├─► tier B extractors, per beat / ~0.5 s: tempo, chord, key, rhythm stats…
                     └─► tier C models, every few s, in workers: AST heads, MAEST, CLAP descriptors
                                   │
                          LensFrame (all parameters, raw + normalised + confidence)
                                   │
                    lens / renderer / mapping.json (later)   ·   recorder → JSON/CSV for research
```

Planned files (create as needed; keep each under ~300 lines):

```
src/sound/
  registry.js        parameter descriptions: { id, name, group, unit, range, normalise, tier, source, verified }
  frame.js           buildAnalysisFrame(samples, state) → { spectrum, mel, chroma, level, … } (shared work)
  extractors/        one file per group: level.js, spectrum.js, pitch.js, rhythm.js, harmony.js, timbre.js, …
  lensFrame.js       toLensFrame(t, values, registry) → { t, params: { id: { raw, value, conf } } }
  eval/              like src/vision/eval: datasets, metrics per parameter, degradations, report
src/sound-lab/       debug page sound-lab.html: live meters for every parameter, file playback with timelines, recorder
scripts/eval-sound.js
```

`LensFrame` (proposal; agree with the team before changing `MusicFrame`, see README):

```js
{
  t: 18342.5,                                   // ms, performance.now(), same clock as MusicFrame/SceneFrame
  params: {
    'level.loudness':   { raw: -18.2, value: 0.71, conf: 1 },    // raw in the registry's unit (LUFS)
    'spectrum.centroid':{ raw: 2140,  value: 0.48, conf: 1 },    // Hz → 0–1 on a log scale
    'pitch.melody':     { raw: 220.0, value: 0.37, conf: 0.82 }, // Hz; conf = voicing probability
    'mood.happy':       { raw: 0.64,  value: 0.64, conf: 0.6 },
    // …
  },
}
```

`MusicFrame` can then be filled from `LensFrame` (its `mood`, `instruments` and `features` fields) without breaking current consumers.

## 5. Parameter catalogue

Priority: **P0** = cheap and clearly useful (do first); **P1** = valuable, moderate work; **P2** = research or expensive.
Tier: A every hop, B per beat / ~0.5 s, C model in a worker.

### Level and dynamics
| id | Meaning | How | Tier | Pri | Accuracy test |
|---|---|---|---|---|---|
| `level.rms` | instantaneous level | RMS of the hop (exists) | A | P0 | synthetic sines at known dBFS (±0.1 dB) |
| `level.loudness` | perceived loudness | EBU R128 / ITU-R BS.1770 K-weighted, momentary (400 ms) and short-term (3 s) LUFS | A | P0 | EBU Tech 3341 test signals (published, free) |
| `level.dynamics` | how much loudness swings | loudness range (LRA) over ~10 s; crest factor (peak/RMS) | B | P1 | EBU Tech 3342 signals; synthetic AM |
| `level.accent` | sudden loudness jumps | positive loudness derivative | A | P1 | synthetic steps |

### Pitch and melody
| id | Meaning | How | Tier | Pri | Accuracy test |
|---|---|---|---|---|---|
| `pitch.melody` | main melody pitch + voicing | YIN/pYIN on the hop; compare with Essentia.js `PredominantPitchMelodia`; later CREPE-tiny or a SwiftF0-type ONNX model if needed | A | P0 | MDB-stem-synth / MIR-1K (raw pitch accuracy ±50 cents, voicing recall/false alarm) |
| `pitch.register` | how high or low the music sits overall | spectral/chroma-weighted pitch centroid over ~1 s | B | P0 | synthetic chords in known octaves |
| `pitch.bass` | bass note | lowest strong partial / low-band chroma | B | P1 | synthetic bass lines; chord datasets' bass annotations |
| `pitch.range` / `pitch.contour` | melodic range and direction (rising/falling) | from melody track over ~2 s | B | P1 | derived from melody accuracy |
| `pitch.vibrato` | vibrato rate/depth | pitch-track modulation 4–8 Hz | B | P2 | synthetic FM |

### Harmony
| id | Meaning | How | Tier | Pri | Accuracy test |
|---|---|---|---|---|---|
| `harmony.chroma[12]` | strength of each pitch class | exists | A | P0 | synthetic tones (exists in tests) |
| `harmony.chord` | current chord (root, quality) | exists (major/minor triads); extend to 7ths, sus, power chords | B | P0→P1 | Isophonics Beatles / McGill Billboard (MIREX weighted chord symbol recall, majmin and sevenths) |
| `harmony.key` / `harmony.mode` | key and major-vs-minor strength | exists (key); add the correlation as key clarity and a major–minor balance | B | P0 | GiantSteps Key, GTZAN key annotations (MIREX key score) |
| `harmony.consonance` | rough vs smooth | sensory dissonance (Plomp–Levelt / Sethares) from spectral peaks; Essentia.js `Dissonance` | B | P1 | synthetic intervals (unison→minor second ranking) |
| `harmony.tension` | tonal tension | distance of the chord from the key (tonal interval space / spiral array) | B | P1 | synthetic cadences (V→I lower than tritone subs) |
| `harmony.changeRate` | chords per second | from chord events | B | P1 | from chord datasets |
| `harmony.tonalness` | tonal vs atonal/noisy | max key correlation, chroma entropy | B | P1 | tonal vs noise/drum-only clips |

### Rhythm and motion
| id | Meaning | How | Tier | Pri | Accuracy test |
|---|---|---|---|---|---|
| `rhythm.beat` / `rhythm.tempo` | beat events, BPM | exists; fix half/double-time (octave) errors | B | P0 | GTZAN-Rhythm / Ballroom / SMC (tempo Acc1/Acc2; beat F-measure ±70 ms, mir_eval-style) |
| `rhythm.onsetRate` | events per second (busy vs sparse) | onset peak-picking rate over ~2 s | B | P0 | synthetic click trains; onset datasets (Böck) |
| `rhythm.pulseClarity` | how clear the beat is | autocorrelation peak strength (already computed inside tempo) | B | P0 | clicks vs ambient pads |
| `rhythm.beatStrength` | how hard each beat hits | onset strength at beat times | B | P1 | synthetic accents |
| `rhythm.syncopation` | off-beat emphasis | onset energy off the beat grid vs on it | B | P1 | synthetic patterns (straight vs syncopated) |
| `rhythm.danceability` | groove | Essentia.js `Danceability` (DFA), or MAEST/AST features | C | P2 | perceptual: compare with Spotify-style labels if available; otherwise unverified |
| `rhythm.meter` | 3/4 vs 4/4 | beat-level autocorrelation | B | P2 | Ballroom (waltz vs others) |

### Timbre and texture
| id | Meaning | How | Tier | Pri | Accuracy test |
|---|---|---|---|---|---|
| `spectrum.centroid` | brightness | spectral centroid (log-Hz) | A | P0 | synthetic: filtered noise at known cutoffs |
| `spectrum.rolloff` | where 85% of energy lies | rolloff | A | P0 | synthetic |
| `spectrum.flatness` | noise-like vs tonal | spectral flatness (Wiener entropy) | A | P0 | white noise ≈1, sine ≈0 |
| `spectrum.bandwidth` / `spectrum.spread` | thin vs full | spectral spread | A | P0 | synthetic |
| `spectrum.flux` | how fast the sound changes | exists (onsets) | A | P0 | synthetic |
| `spectrum.bands[n]` | energy in sub-bass, bass, low-mid, mid, high-mid, presence, air | mel/octave band energies | A | P0 | synthetic sines per band |
| `timbre.mfcc[13]` | timbre fingerprint | MFCC from the mel bands already used for MAEST | A | P1 | compare with a reference implementation (librosa) on fixed clips |
| `timbre.harmonicity` | tonal vs percussive balance | HPSS (median filtering) energy ratio, or harmonic-to-noise ratio | B | P1 | sustained tones vs drum loops |
| `timbre.roughness` / `timbre.sharpness` | psychoacoustic roughness, sharpness (Zwicker/Aures) | from bark bands | B | P2 | published reference values for test signals |
| `timbre.attack` | soft vs sharp starts | log attack time at onsets | B | P1 | synthetic envelopes |
| `timbre.distortion` | grit | AST "Distortion" + spectral flatness in highs | C/A | P1 | clean vs distorted guitar pairs |

### Space
| id | Meaning | How | Tier | Pri | Accuracy test |
|---|---|---|---|---|---|
| `space.width` / `space.pan` | stereo width, where sounds sit L–R | needs **stereo kept** (today the worklet mixes to mono): inter-channel correlation, level difference | A | P1 | synthetic panned/decorrelated noise (only for files and stereo inputs; a phone mic is mono) |
| `space.reverb` | how roomy or echoey | AST "Reverberation"/"Echo" + decay-time estimate | C/B | P2 | dry vs convolved with known room impulse responses |

### Semantic: what it is and how it feels (models)
| id | Meaning | How | Tier | Pri | Accuracy test |
|---|---|---|---|---|---|
| `genre.*` / `style.*` | genre, family, 400 styles | exists (AST, MAEST) | C | P0 (measure) | GTZAN (with its known faults), FMA-small, own concert clips: accuracy + confusion matrix |
| `mood.*` | happy, sad, tender, exciting, angry, scary, funny | **free**: the AST labels already computed | C | P0 | MTG-Jamendo moodtheme subset; check per-label ROC-AUC |
| `instrument.*` | which instruments are playing, how strongly | **free**: AST instrument labels; later MAEST/OpenMIC heads | C | P0 | OpenMIC-2018 (20 instruments, per-label AUC/F1), IRMAS |
| `voice.*` | singing present, male/female, choir, rap | **free**: AST voice labels | C | P0 | vocal activity datasets (Jamendo VAD, MedleyDB) |
| `context.*` | applause, cheering, crowd, silence, speech between songs | **free**: AST labels | C | P0 | own concert recordings (data teammate's `concert_sources.csv`) |
| `affect.valence` / `affect.arousal` | positive/negative, calm/energetic: the classic emotion axes | small regressor on CLAP/MAEST embeddings, trained in Python on DEAM / PMEmo, exported to ONNX | C | P1 | DEAM/PMEmo held-out split (R², Pearson r) |
| `descriptor.*` | any words: warm, bright, dark, dreamy, aggressive, smooth, metallic, airy… | CLAP: audio embedding vs text embeddings of a configurable word list (same trick as the Japanese styles; text embeddings precomputed) | C | P1 | relative only: correlate with surveys later; mark `unverified` |

### Structure (over time)
| id | Meaning | How | Tier | Pri | Accuracy test |
|---|---|---|---|---|---|
| `structure.novelty` | "something just changed" | self-similarity novelty on MFCC/chroma over ~10–30 s | B | P1 | SALAMI / Harmonix section boundaries (hit rate ±3 s) |
| `structure.energyTrend` | build-up vs breakdown | slope of loudness, onset rate and brightness over ~8 s | B | P1 | annotated EDM drops (own small set) |
| `structure.section` | intro/verse/chorus/drop | P2, research | C | P2 | SALAMI / Harmonix |

## 6. Accuracy: how every parameter gets measured

Build `src/sound/eval/` and `scripts/eval-sound.js`, the same pattern as `src/vision/eval` on the vision branch:

1. **Test signals first** (no downloads): extend `tests/fixtures/synth.js` with tones, chords, click trains, noise, envelopes, panned signals, EBU loudness signals. These are unit tests, run on every `npm test`.
2. **Datasets** (stay on the shared drive, never in git; record source and licence per README). Listed per parameter above. Start with the free, easy ones: GTZAN + its tempo/key/beat annotations, GiantSteps Key, Ballroom, MDB-stem-synth, EBU test signals, OpenMIC-2018, MTG-Jamendo moods, DEAM.
3. **Metrics** per type, using the standard MIR measures so results compare with published work: tempo Acc1/Acc2, beat F-measure, MIREX key score, chord symbol recall, raw pitch accuracy, voicing recall/false alarm, ROC-AUC per label, R² for valence/arousal, ±dB for loudness.
4. **Degradations.** Every dataset run is repeated with crowd noise mixed at several SNRs, reverb, −30 and −50 dBFS input, clipping, and a phone-mic band limit. That gives a "clean vs concert" score per parameter, which is the number that matters for live use.
5. **Causes** (like the vision report). Each error says which step caused it, for example:
   - tempo: half/double-time vs onset detection
   - chord: the chroma was wrong vs the chord template didn't fit
   - pitch: an octave error vs an unvoiced frame

   That way a bad score points at the step to fix.
6. **Speed.** Microseconds per extractor per hop; total CPU per tier, measured in the lab on a phone-class device.

Report: Markdown + JSON per run (`eval/sound/<date>/`), with one table of all parameters: clean accuracy, concert accuracy, cost, verified yes/no.

## 7. Phases (each ends with tests, coverage ≥ 80%, and the Status log updated)

| Phase | Work | Done when |
|---|---|---|
| **0 · Skeleton** | `registry.js`, `frame.js` (shared spectrum/mel/chroma), `lensFrame.js`; port existing values (level, onset, tempo, chord, key, chroma) into the registry; eval harness with synthetic signals; `sound-lab.html` showing every registered parameter as a live meter | existing parameters appear in the lab, each with a synthetic-signal test |
| **1 · Free wins** | AST heads (moods, instruments, voice, context) out of the existing worker; spectral shape + bands + flux; EBU loudness; onset rate; pulse clarity; recorder (session → JSON/CSV) | ~40 parameters live; loudness passes EBU 3341; AST heads measured on one dataset each |
| **2 · Pitch and harmony** | melody pitch + voicing (YIN/pYIN, compare with Essentia.js); register, bass; key clarity + mode; consonance; tension; chord change rate; 7th/sus chords | pitch and key scored on MDB-stem-synth / GiantSteps, clean and concert |
| **3 · Rhythm accuracy** | fix tempo octave errors; beat F-measure; syncopation; beat strength; meter | tempo/beat scored on Ballroom/GTZAN-Rhythm, clean and concert |
| **4 · Feeling** | valence/arousal regressor (Python, DEAM/PMEmo → ONNX); CLAP descriptor list (configurable words) | valence/arousal r reported on a held-out split |
| **5 · Timbre, space, structure** | MFCC, harmonicity, attack, roughness/sharpness; stereo width/pan (keep stereo for files and stereo inputs); novelty, energy trend | each with its test signal; novelty scored on SALAMI or Harmonix |
| **6 · Hand-off** | `LensFrame` agreed with the team; `MusicFrame` fields filled from it; parameter list + accuracy report delivered to the mapping work | team sign-off |

## 8. Libraries and models (decide by measuring)

- **Own pure JS** (preferred for simple DSP, matching the repo's style): level, spectral shape, bands, flux, onset rate, pulse clarity, chroma, YIN.
- **Essentia.js** (WASM; AGPL-3.0, acceptable: the project is non-commercial): melody (Melodia), dissonance, danceability, loudness EBU, HPCP. Use it as a *reference* in tests even where our own version is used live.
- **Meyda** (MIT): quick reference for spectral features / MFCC.
- **Models already loaded:** AST (moods, instruments, voice, context: free), MAEST, CLAP (descriptors).
- **Possible extra models** (only if a measured gap needs one): CREPE-tiny/SwiftF0-type pitch ONNX; Python-trained valence/arousal head.
- Training/evaluation in Python can reuse the uv setup from the vision branch (`eval/vision_bench/pyproject.toml`). Keep the Python environment outside OneDrive.

## 9. Decisions needed from the user / team

1. Is `LensFrame` (section 4) acceptable as a new format next to `MusicFrame`? (README: format changes need all three people's agreement.)
2. Keep **stereo** through the worklet (needed for `space.*`; phone mics are mono anyway)?
3. Which device must the lens run on live (phone model)? This sets the CPU budget.
4. Dataset downloads: OK to fetch GTZAN, GiantSteps, Ballroom, MDB-stem-synth, OpenMIC, MTG-Jamendo, DEAM to the shared drive (all research-use licences)?
5. Who owns the descriptor word list for CLAP (UI/research teammate)?

## 10. Conventions for agents

- Read `README.md` (Contributing, data and privacy rules) and this plan first. Audio and ML code must not import React. Small pure functions, no mutation, tests first, coverage ≥ 80% (`npm run coverage`), Conventional Commits.
- No audio, datasets or model files in git. Never send recordings to cloud services without the team's consent.
- Commit only when the user asks; work on `feat/sound-parameters` or a branch from it.
- Windows dev machine: `python` is the Store stub, so use `uv`. On PowerShell use `npm.cmd` if scripts are blocked.

## Status log (newest first)

- 2026-12-09: plan written (this file). Nothing implemented yet. Vision prototype pushed to `feat/vision-test-build`.

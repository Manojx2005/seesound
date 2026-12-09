# Chromesthesia: what research says, and the sound parameters it implies

> Research summary for the sound lens (see `docs/sound-lens-plan.md`). Written 2026-12-09 from published studies; summaries, not quotes. Verify details in the sources before using exact numbers.

## 1. What music-colour synesthetes experience

- **More than colour.** Sounds evoke colour *together with* shape, texture, size, movement and sometimes a location in space. Typical descriptions are fireworks-like forms that appear, drift and fade, or a trumpet as an orange triangle in front of the listener. ([Wikipedia: Chromesthesia](https://Wikipedia.com/wiki/Chromesthesia))
- **Projectors and associators.** Some see the colours out in space (projectors); others see them "in the mind's eye" (associators). The lens recreates the projector view.
- **Personal but stable.** Two synesthetes rarely agree on a sound's colour; Liszt and Rimsky-Korsakov disagreed about key colours. But each person is very consistent over time, and more precise and consistent than non-synesthetes ([Ward, Huckstep & Tsakanikos 2006, *Cortex*](https://web-archive.southampton.ac.uk/cogprints.org/6268/1/Cortex_sound-colour_Synaesthesia.pdf)). **Consequence for SeeSound:** there is no single "correct" palette. The lens needs **profiles** (presets plus profiles a real synesthete tunes), and the same sound must always give the same colour.
- **What triggers it varies.** Music researchers group the triggers ("inducers") into four families: **pitch** (single tones and chords), **tonality** (keys), **timbre** (instruments), and **compositional style** ([Curwen 2018](https://eprints.whiterose.ac.uk/129726)). Curwen later describes it as conceptual and action-grounded, not purely sensory. For some people only speech triggers it; for others any sound does, including dishes or a dog barking.
- **Direct, not through emotion.** Non-synesthetes match colours to music *through emotion*: fast, major-key music gets lighter, more saturated, yellower colours; slow, minor music gets darker, greyer, bluer ones, consistently in the US and Mexico ([Palmer et al. 2013, *PNAS*](https://pmc.ncbi.nlm.nih.gov/articles/PMC3670360); extended to 34 excerpts across genres in [Whiteford et al. 2018](https://pmc.ncbi.nlm.nih.gov/articles/PMC6240980)). Palmer's group reports that true synesthetes did *not* show the tempo effect, which suggests their colours come from direct sound properties ([Berkeley News](https://news.berkeley.edu/?p=34640)). **Consequence:** we need both kinds of parameters: direct acoustic ones for a "synesthete" lens, and emotional ones for an "everyone" lens.

## 2. Which sound properties drive which visual properties

| Sound property | Visual property | Evidence |
|---|---|---|
| **Pitch class** (C, D, E…) | **Hue**: on average a rainbow, do = red … si = violet, saturation falling along the scale | [Itoh et al. 2017, *Sci Rep*](https://www.nature.com/articles/s41598-017-18150-y) (15 Japanese synesthetes with absolute pitch). Colour follows the note *name*: C♯ reddish, D♭ yellowish. Absolute pitch isn't required ([Itoh & Nakada 2018](https://www.pubmed.gov/29259260/)). Some "one-step" synesthetes don't follow the rainbow ([Cao & Ueda 2025](https://www.ncbi.nlm.nih.gov/pmc/articles/PMC11758358/)) |
| **Pitch height** (octave, register) | **Lightness** (higher = lighter); also higher in space and smaller | Ward et al. 2006 (synesthetes and controls alike); crossmodal-correspondence reviews ([Spence & Di Stefano 2022](https://iris.cnr.it/retrieve/9f6817c1-d363-4cdf-b945-4d2f8d192b1f/spence-di-stefano-2022-coloured-hearing-colour-music-colour-organs-and-the-search-for-perceptually-meaningful.pdf)) |
| **Timbre** (instrument) | **Saturation / chroma**, and **shape** | Rich instrument tones (piano, strings) look more colourful than pure tones; timbre changed the shape of the form more than pitch changed its shade (Ward et al. 2006). Timbre-colour synesthesia is reported by ~26% of music-colour synesthetes |
| **Spectral centroid, harmonicity, percussive loudness** | Colour of a timbre | Strongest correlates in [Reuter et al. 2025](https://www.frontiersin.org/journals/psychology/articles/10.3389/fpsyg.2025.1697918/full). Removing partials made colours less saturated and lighter; morphing one instrument into another moved the colour gradually ([interactive figures](https://muwiserver.univie.ac.at/synesthesia/)) |
| **Loudness** | **Brightness and size** | Classic crossmodal correspondence; loudness and brightness are "how much" dimensions ([Motoki, Marks & Velasco 2023](https://ora.ox.ac.uk/objects/uuid:962580c5-4be1-4cdf-b7cd-d5cc320a257c/files/rvm40xs226)) |
| **Key / tonality** | **Overall hue** of a passage | Key-colour synesthesia (Scriabin, Rimsky-Korsakov); also triggered by *written* key signatures ([Curwen 2022](https://eprints.whiterose.ac.uk/182250/)) |
| **Chords and intervals** | Colour mixes or new colours | Single notes *and* dyads were tested in Ward et al. 2006 |
| **Mode, tempo, emotion** | Saturation, lightness, warm–cool (non-synesthetes) | Palmer et al. 2013; Whiteford et al. 2018 |
| **Movement in the music** (melody direction, rhythm) | **Motion** of forms | Synesthetes' descriptions (forms that move, drift, fade); pitch up = higher in space |
| **Where a sound is** | **Location** of the form (projectors) | Projector reports |

Caveat: much of this comes from small groups, averages and summaries. Individuals differ, which is why the lens needs profiles and a way to tune them.

## 3. Parameters to extract

What changes from `docs/sound-lens-plan.md`:
- **Notes become first-class events.** Tone-colour synesthesia works note by note, so each note needs its own event, not only a melody line.
- **Note names need spelling.** Itoh's results show the colour follows the note *name*, so C♯ and D♭ must be told apart, using the key.
- **Tuning matters.** A pitch class is only right if the band's tuning is known; today the code assumes A = 440 Hz.
- **Timbre uses Reuter's three features.** Spectral centroid, harmonicity and percussive loudness predicted synesthetes' colours.
- **Everyday sounds count.** Speech and other sounds trigger colour for some synesthetes.

Status: ✅ exists, 🟡 partly exists, ⬜ new. Priority: P0 first, then P1, then P2.

### A. Notes and pitch: drives hue (pitch class) and lightness (height)

| Parameter | Why | Status | Pri |
|---|---|---|---|
| `note.events` | Each note: start time, pitch class, octave, MIDI number, loudness, duration, instrument if known (polyphonic). The core input of tone-colour synesthesia | ⬜ | P0 |
| `note.name` | Spelled name (C♯ vs D♭, chosen from the key), in letter names *and* fixed do-re-mi (the Japanese synesthetes used solfège) | ⬜ | P0 |
| `pitch.classes[12]` | Strength of each pitch class now (chroma) | ✅ | P0 |
| `pitch.height` | Octave or register of what sounds (overall and per note) → lightness | ⬜ | P0 |
| `pitch.melody` | Main melody pitch and whether it's sung or played (voicing) | ⬜ | P0 |
| `pitch.bass` | Bass note | ⬜ | P1 |
| `pitch.contour` | Melody rising or falling, and how fast → movement and vertical position | ⬜ | P1 |
| `tuning.offsetCents` | How far the band is from A = 440 Hz, so pitch classes stay right | ⬜ | P0 |
| `pitch.vibrato` | Vibrato rate and depth → shimmer | ⬜ | P2 |

### B. Harmony and tonality: drives the overall hue and colour mixing

| Parameter | Why | Status | Pri |
|---|---|---|---|
| `harmony.key` + `harmony.keyClarity` | Key-colour synesthesia; clarity tells whether a key is established | 🟡 (key exists) | P0 |
| `harmony.mode` | Major ↔ minor balance (also an emotion cue) | 🟡 | P0 |
| `harmony.chord` | Root, quality, 7ths/sus/power chords | 🟡 (major/minor only) | P0 |
| `harmony.intervals` | Which intervals sound together (dyads were tested in Ward et al. 2006) | ⬜ | P1 |
| `harmony.consonance` | Smooth vs rough (sensory dissonance) → texture | ⬜ | P1 |
| `harmony.tension` | Distance from the key → intensity | ⬜ | P1 |
| `harmony.changeRate` | How often chords change | ⬜ | P1 |

### C. Timbre: drives saturation, shape and texture

| Parameter | Why | Status | Pri |
|---|---|---|---|
| `timbre.spectralCentroid` | Brightness of the sound; a top predictor in Reuter et al. 2025 | ⬜ | P0 |
| `timbre.harmonicity` | Tonal vs noisy (harmonicity strength); a top predictor | ⬜ | P0 |
| `timbre.percussiveLoudness` | Loudness of the percussive part (harmonic–percussive split); a top predictor | ⬜ | P0 |
| `timbre.richness` | Number and strength of partials: more partials = more saturated (Reuter, Ward) | ⬜ | P0 |
| `instrument.*` | Which instruments sound, and how strongly (AST labels, already computed) | ⬜ (free) | P0 |
| `timbre.attack` | Sharp vs soft starts → edge sharpness of shapes | ⬜ | P1 |
| `timbre.flatness`, `timbre.rolloff`, `timbre.bands[7]` | Noisiness, high-end energy, energy per frequency band | ⬜ | P1 |
| `timbre.roughness`, `timbre.sharpness` | Psychoacoustic texture | ⬜ | P2 |
| `timbre.mfcc[13]` | Timbre fingerprint (for profiles that colour sounds by similarity) | ⬜ | P1 |
| `timbre.distortion` | Grit (AST "Distortion" + high-band noise) | ⬜ (free part) | P1 |

### D. Loudness and dynamics: drives brightness and size

| Parameter | Why | Status | Pri |
|---|---|---|---|
| `level.loudness` | Perceived loudness (EBU R128, LUFS) | 🟡 (RMS exists) | P0 |
| `level.accent` | Sudden jumps (hits, crescendo peaks) | ⬜ | P0 |
| `level.dynamics` | How much the level swings | ⬜ | P1 |

### E. Rhythm and motion: drives movement of forms

| Parameter | Why | Status | Pri |
|---|---|---|---|
| `rhythm.beat`, `rhythm.tempo` | Beat events, BPM (fix half/double-time errors) | ✅ (accuracy unmeasured) | P0 |
| `rhythm.onsetRate` | Busy vs sparse → how many forms appear | ⬜ | P0 |
| `rhythm.pulseClarity` | Clear beat vs floating | ⬜ | P1 |
| `rhythm.beatStrength`, `rhythm.syncopation` | Hit strength; off-beat feel | ⬜ | P1 |

### F. Emotion: for the non-synesthete ("everyone") lens

| Parameter | Why | Status | Pri |
|---|---|---|---|
| `mood.*` | Happy, sad, tender, exciting, angry, scary, funny (AST, already computed) | ⬜ (free) | P0 |
| `affect.valence`, `affect.arousal` | Emotion axes behind the Palmer colour findings | ⬜ | P1 |
| `descriptor.*` | Words like warm, bright, dark, dreamy, aggressive, via CLAP | ⬜ | P1 |

### G. Space: drives where forms appear (projector view)

| Parameter | Why | Status | Pri |
|---|---|---|---|
| `space.pan`, `space.width` | Left–right position, stereo width (needs stereo input) | ⬜ | P1 |
| `space.reverb` | Roomy vs dry → distance and blur | ⬜ (free part) | P2 |
| *(camera)* performer position | Which player makes the sound, from the paused vision prototype | prototype | later |

### H. Style and context

| Parameter | Why | Status | Pri |
|---|---|---|---|
| `genre.*`, `style.*` | The "compositional style" inducer family | ✅ | P0 (measure) |
| `voice.*` | Singing, male/female, choir, rap, speech (some synesthetes react only to voices) | ⬜ (free) | P0 |
| `sound.event.*` | Non-music sounds (applause, crowd, speech between songs, everyday sounds) | ⬜ (free) | P1 |
| `structure.novelty`, `structure.energyTrend` | "Something changed", build-up vs drop | ⬜ | P1 |

## 4. Consequences for how SeeSound works

1. **Profiles over a fixed palette.** Ship presets (the Itoh rainbow, Scriabin which is already in `src/harmony/colors.js`, emotion-based Palmer-style) plus a profile a synesthete can tune. Store every parameter so any profile can use any input.
2. **Consistency is a feature.** The same note, chord or timbre must always produce the same colour, so smoothing must not drift colours.
3. **Validate with synesthetes.** The plan's interview track should run a short consistency test (same sounds repeated, as in the Synesthesia Battery) and record what each person reports: hue, lightness, saturation, shape, texture, movement and location. Those answers fill the mapping and confirm which parameters matter.
4. **Accuracy priorities follow from this.** Pitch class, octave, note onsets, tuning and timbre features must be the most accurate, because synesthetes are precise about exactly these.

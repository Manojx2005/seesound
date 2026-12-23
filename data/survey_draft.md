# Synesthete survey: v1

> **Status: v1 for ML lead review. Not to be posted or shared outside the team yet.** Data wrote the questions and the data format; UI/UX owns the wording, the flow and the colour picker. The points that were marked **[UI/UX]** in v0 have proposed answers below, listed under "Decisions (v1)", for the UI/UX teammate to confirm. Nothing has been piloted yet. Background: `docs/chromesthesia-research.md`. Profiles it will test: `data/mapping.json`.

## Goals

1. **Fill the mapping.** Record which colour (and shape, texture, movement, place) each person sees for single notes, octaves, chords, keys and instruments.
2. **Check it's real and stable.** Synesthetes are very consistent over time, so we repeat every sound and measure the spread, as the Synesthesia Battery does (Eagleman et al. 2007).
3. **Rate the presets.** Find out how close Scriabin, Rimsky-Korsakov, Newton and the Itoh rainbow come to each person's own colours, and which sound properties matter most to them.

## Rules (from `data/README.md` §7)

- Consent first: nobody takes part without agreeing on the first screen. They can stop at any time and ask for their answers to be deleted.
- Answers are anonymous: store a participant ID (`P001`, `P002`…), never a name or email. If we need to contact someone again, the contact list is kept separately and off the repo.
- Non-synesthetes are welcome too. Their answers are the comparison group for the "everyone" lens.

## Setup

- About 25 minutes, in a browser, headphones or good speakers. **Proposed v1:** a stand-alone page (same codebase, its own route such as `/survey`), not inside the app, in English and Japanese. A progress bar is shown, with a natural break after Part C.
- A volume check before starting, and a short practice question.
- Every sound is played by the app (synthesised piano, or recorded instruments for part E), so everyone hears exactly the same thing.
- Colour answers use one colour picker everywhere, with a **"no colour"** button and a **"not sure"** button. Store the colour as `#rrggbb`. **Proposed v1:** a full 2D field (hue across, saturation down) plus a lightness slider, like the Synesthesia Battery, with a large swatch of the current pick. Not a hue ring, which hides saturation that Part E asks about.
- Screen check before Part C: ask device type (phone / tablet / laptop / desktop monitor), ask people to turn off night mode, blue-light filters, True Tone and auto-brightness and to set brightness high, then show a grey ramp of 8 steps ("can you tell all 8 apart?"). Store the answers with the participant. Everyone does the whole survey on one device.
- Sounds in random order; each item can be replayed.

## Part A: About you (2 min)

1. Age range (under 18 / 18–24 / 25–34 / 35–49 / 50+). Under 18 needs a parent's consent.
2. Musical training: none / under 2 years / 2–5 / 5–10 / over 10.
3. Main instrument(s), if any.
4. Do you have absolute (perfect) pitch? yes / no / not sure. Can you name a note you hear without a reference? (Optional quick check: 5 notes to name.)
5. Which note names do you think in? C D E… / do re mi (fixed do) / do re mi (movable do) / other.
6. First language(s).

## Part B: Do you see colours with sound? (3 min)

7. When you hear music, do you experience colours? never / sometimes / always.
8. What triggers them? (tick all) single notes · chords · keys · particular instruments · voices · speech · everyday sounds · music style · written notes or key signatures.
9. Where are the colours? out in space in front of me (projector) / in my mind's eye (associator) / both / not sure.
10. Besides colour, do you see shape · texture · movement · size · position? (tick all, then describe in a sentence)
11. Have the colours stayed the same since childhood? yes / mostly / no / don't know.
12. Do you have other synesthesia (letters or numbers with colours, days with colours, etc.)?

People who answer "never" to 7 skip to Part F.

## Part C: Single notes, consistency test (8 min)

- 12 pitch classes × **3 repetitions** = 36 trials, piano timbre, middle octave (C4–B4), 1 s each, random order.
- For each: pick the colour (or "no colour"), then confidence 1–5.
- Score: for each note, the average colour distance between the 3 picks (as in the Battery, in RGB or better CIELAB). Lower = more consistent. **[Data]** Decide the cut-off after a pilot.
- Spelled names: also play C♯ in a passage that clearly makes it C♯ (A major), and the same pitch as D♭ (A♭ major). Ask for its colour in each. Itoh et al. found the colour follows the *name*, so this tests whether the app must spell notes.

## Part D: Height, chords and keys (5 min)

13. **Octaves:** the same note (A) in 4 octaves, random order. Colour for each. (Research says higher → lighter.) **Proposed v1:** kept. It is only 4 trials (under a minute) and tests the height-to-lightness rule the app relies on.
14. **Chords:** C major vs C minor, G major vs G minor, played as block chords. Colour for each, and: is the chord's colour a mix of its notes, the colour of its root, or a colour of its own?
15. **Keys:** 4 short progressions establishing C major, A minor, E♭ major, F♯ major. Colour of each key. Does the key colour the whole passage, or do you see the notes?

## Part E: Instruments and timbre (4 min)

16. The same note (A4) on piano, violin, flute, trumpet, electric guitar, and a pure sine tone. Colour, then saturation and shape: does the instrument change the hue, how vivid it is, its shape, or nothing?
17. A drum hit and a hand clap: any colour? any shape?
18. Optional: a sung vowel (male, female) on the same note.

**Proposed v1:** items 17 and 18 move to an optional "bonus" screen after Part G, which brings the main survey from about 27 to about 25 minutes. Item 16 stays in the main flow.

## Part F: The presets (3 min)

19. Play a short melody (one octave up and down) four times, each coloured with one preset from `data/mapping.json`: Scriabin, Rimsky-Korsakov, Newton, Itoh rainbow. Order randomised, names hidden until the end.
20. For each: how close to what you see? (1 = nothing like it, 5 = exactly). Non-synesthetes: how well does it fit the music?
21. Which would you start from to make your own profile?

## Part G: Open questions (2 min)

22. Describe what you see during your favourite song, in a few sentences.
23. What would make a "see the music" app feel right to you? What would feel wrong?
24. May we contact you again for a 30-minute interview? (If yes, the contact goes in the separate list.)

## Data format

One row per answer in `survey_responses.csv` (kept off the repo if it has free text that could identify someone):

`participant_id,part,item_id,stimulus,repeat,answer_type,colour_hex,value,confidence,rt_ms,timestamp`

- `item_id` like `C-note-C4`, `D-oct-A2`, `E-timbre-violin-A4`, `F-preset-itoh-rainbow`.
- `answer_type`: `colour` / `no_colour` / `not_sure` / `rating` / `choice` / `text`.
- Per-person profiles built from Part C become new entries in `data/mapping.json` (`inducer: pitch-class`, `hexOrigin: measured`, id `participant-P001`), only with that person's consent.

## Decisions (v1)

Proposed answers to the v0 [UI/UX] list. Tick each one once the UI/UX teammate agrees; UI/UX owns the final wording on screen.

- [ ] **Where it runs:** a stand-alone web page in the same codebase, not inside the app. It needs no microphone or camera permission, non-users can take it, every sound plays the same way, and answers stay separate from app data. **Languages:** English and Japanese at launch; more only if recruiting calls for it.
- [ ] **Colour picker:** full 2D field (hue × saturation) plus a lightness slider, as in the Synesthesia Battery, so our consistency scores compare with published ones. "No colour" and "not sure" buttons on every colour screen.
- [ ] **Screen differences:** device type question, ask people to turn off night mode, blue-light filters and auto-brightness, an 8-step grey-ramp check, and one device for the whole survey. Consistency (Part C) is measured within a person on one screen, so most screen bias cancels out. Comparisons between people use CIELAB and are reported with this caveat.
- [ ] **Length:** about 25 minutes instead of 27. Part E items 17–18 become an optional bonus screen at the end; the octave question stays. A progress bar and a break after Part C.
- [ ] **Recruiting (once approved, not before):** synesthesia groups (for example r/synesthesia and national synaesthesia associations), university music schools and music groups, and the Japanese pitch-class synesthete community. Reuse the recruitment post and consent note from the UI/UX interview kit so both use the same wording.
- [ ] **Pilot:** 3 people before release: one synesthete, one trained musician who is not a synesthete, and one person taking it in Japanese. Time each part, check the picker on a phone and a laptop, and set the Part C consistency cut-off **[Data]** from the pilot.

Still open for the ML lead: whether under-18s are allowed at all (v1 still says parental consent), and where `survey_responses.csv` is stored.

## Sources

- Eagleman, D. M. et al. (2007). A standardized test battery for the study of synesthesia. *Journal of Neuroscience Methods*, 159(1), 139–145.
- Itoh, K. et al. (2017). Musical pitch classes have rainbow hues in pitch class-color synesthesia. *Scientific Reports*, 7, 17781.
- Ward, J., Huckstep, B. & Tsakanikos, E. (2006). Sound-colour synaesthesia. *Cortex*, 42(2), 264–280.
- Others as in `docs/chromesthesia-research.md`.

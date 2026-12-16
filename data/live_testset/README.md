# Live-noise test set

Clips recorded at real gigs, with crowd noise, to measure how much the genre model drops outside the studio.
Like `data/genre_testset/`, **the audio lives on the team's shared drive (`live_testset/`), never in git.** This folder holds only the manifest.

How to record your own clips (in Mongolian): [`docs/live-recording-guide.mn.md`](../../docs/live-recording-guide.mn.md).

## manifest.csv columns

The first eight columns are the same as `data/genre_testset/manifest.csv`, so `eval/genre_eval.py` reads both.

| Column | Example | Meaning |
|---|---|---|
| `clip_id` | `gig-rock-20261220-01` | Unique id. Own recordings: `gig-<family>-<yyyymmdd>-<nn>`. FMA concert clips: `fmalive-<family>-<track id>` |
| `file` | `phone/2026-12-20_UB-Jazz-Club_01.m4a` | Path relative to the shared drive's `live_testset/` folder |
| `source` | `own-recording` | `own-recording`, `FMA-full` or `Freesound` |
| `license` | `own-recording-internal` | Own gig recordings: `own-recording-internal` (the music belongs to the band, so internal testing only, never share the audio). FMA: the track's CC licence |
| `true_genre` | `Rock music` | AudioSet label from `data/taxonomy.json` |
| `true_family` | `rock` | Family id from `data/taxonomy.json` |
| `duration_s` | `30.0` | Length in seconds |
| `notes` | `"Song" by Band; encore` | Title, artist, anything unusual |
| `condition` | `phone-gig` | `phone-gig` (own phone at a gig), `live` (an FMA concert recording, board or room mic), `phone-sim` (an FMA clip run through `eval/phone_sim.sh`) |
| `crowd_level` | `high` | `low` (quiet room, some chatter), `medium` (talking, some cheering), `high` (shouting, singing along, applause over the music) |
| `device` | `iPhone 13, Voice Memos` | Phone model and recorder app |
| `venue` | `UB Jazz Club` | Where |
| `position` | `middle` | `front`, `middle`, `back` or `side`/`bar` |
| `distance_m` | `8` | Rough distance to the speakers or stage, in metres |
| `indoor` | `yes` | `yes` or `no` |
| `start_s` | `95` | Where the clip starts in the original recording or track, in seconds |
| `app_family_seen` | `rock` | What the app showed on the phone at that moment, if you had it open (optional) |
| `source_url` | `https://freemusicarchive.org/…` | FMA or Freesound page (not for own recordings) |

## Running the evaluation

```bash
python eval/live_eval.py --audio-root "<shared drive>/live_testset"
```

Reports go to `eval/reports/live/`: one folder of the usual reports per `condition`, plus `live_vs_studio.md` and `live_vs_studio.csv`, which compare each condition with the studio test set on the same families.

## Current clips (v0, 2026-12-14)

- 10 `live` clips from concert recordings on the Free Music Archive (WFMU's Monty Hall, PDX Pop Now, ATP, Blip Festival, Golden Festival and others), 7 families: Pop 2, Rock 2, Hip hop & R&B 2, Electronic, Jazz & Blues, Country & Folk, World. Cut from the full tracks (`fma_full.zip`) at moments where AudioSet's Crowd / Cheering / Applause / Yell labels are present while the music still plays (Music ≥ 0.3). 4 are mid-song, 6 are song endings with applause over the last bars, so several clips are shorter than 30 s. All Creative Commons (BY-NC-SA or BY-NC-ND); each clip's licence, artist, title and FMA page are in the manifest. Internal testing only, don't publish the audio.
- Not covered: Classical, Vocal & Spiritual and Ambient. Their audiences are silent while the music plays, so none of the 13 candidate tracks had crowd noise over music.
- 10 `phone-sim` clips: the same 10 clips through `eval/phone_sim.sh` (phone-like mic: low cut, AGC-style compression, light clipping, 64 kbit/s AAC). A stand-in until there are real phone recordings.
- 10 `phone-gig` clips (2026-12-16): **found recordings, not our own**. Live performances recorded on a phone's built-in mic by Freesound users (source `Freesound`, clip ids `fsphone-<family>-<Freesound id>`), 6 families: Rock, Electronic, Jazz & Blues 2, Country & Folk, World 3, Vocal & Spiritual 2. Settings: a rock concert with the audience singing along, a psytrance festival, a garage band heard from the street, buskers, a bagpipe band, a gamelan party, Holi street music, two church choirs. Little crowd noise in most of them. Cut (30–60 s) from the Freesound HQ previews (128 kbit/s MP3), at the loudest 45 s for long recordings. Licence, author and Freesound page per clip are in the manifest. Own recordings from a real gig (see the guide) should still replace or join them.

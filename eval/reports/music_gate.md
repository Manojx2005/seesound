# Music or noise: check on real sound

> **Measured on an older version** (`f70bc88`). The rule against fans and air conditioners (`MACHINE` in `src/ar/musicDetector.js`) was added later, so these numbers do not describe the current app. Run it again on the same clips.

2026-12-22. `node eval/music_gate.mjs <folder>` on 30 real clips (15 music, 15 not music), code at `f70bc88`, gate settings unchanged.

**17 of 30 clips judged right**: 6 of 15 music clips and 11 of 15 noise clips. On the earlier synthetic clips it was 24 of 24.

- The AR view would stay dark, or react only part of the time, for most real music: all 3 solo singers, both telephone or speaker clips and 4 of 5 phone-gig clips fail.
- It would react to a steady machine: the air conditioner and the desk fan count as music 100 % of the time.
- It works on clear, close recordings: all 3 guitar clips and both EDM tracks pass, plus the subway kora player.
- Applause, crowds, street traffic, Japanese talk, the English talk and the TV talk show are all correctly ignored.

| Group | Right |
|---|---|
| Music: EDM | 2 of 2 |
| Music: acoustic guitar | 3 of 3 |
| Music: phone-gig clips | 1 of 5 |
| Music: someone singing alone | 0 of 3 |
| Music: through a telephone or a distant speaker | 0 of 2 |
| Noise: Japanese talk (conversation, street, restaurant) | 3 of 3 |
| Noise: English talk | 1 of 2 |
| Noise: café | 1 of 2 |
| Noise: concert crowd, no band playing | 2 of 2 |
| Noise: applause | 2 of 2 |
| Noise: air conditioner, fan | 0 of 2 |
| Noise: street traffic | 1 of 1 |
| Noise: TV talk show | 1 of 1 |

## Output

A clip is right when music counts as music at least 80 % of the time, or noise at most 5 %. ✗ marks a wrong clip.

```
clip                               want  music% first-on clear p10/50/90  hold p10/50/90
music_edm_free_song.wav            music   100%     1.7s  0.83/0.97/1.00   0.37/0.53/0.73 
music_edm_progressive_house.wav    music   100%     1.7s  0.93/1.00/1.00   0.40/0.60/0.73 
music_gig_festival_electronic.wav  music    34%    16.9s  0.00/0.33/0.80   0.00/0.27/0.70   ✗
music_gig_garage_jazz.wav          music     0%        —  0.00/0.00/0.10   0.00/0.00/0.10   ✗
music_gig_holi_dhol.wav            music    40%     7.6s  0.20/0.40/0.60   0.10/0.33/0.50   ✗
music_gig_rock.wav                 music    79%     4.7s  0.33/0.73/0.97   0.27/0.50/0.83   ✗
music_gig_subway_kora.wav          music   100%     1.9s  0.90/0.97/1.00   0.37/0.57/0.90 
music_guitar_cheap_mic.wav         music   100%     1.7s  0.97/1.00/1.00   0.43/0.60/0.87 
music_guitar_fingerstyle.wav       music   100%     1.7s  0.90/0.93/1.00   0.40/0.60/0.83 
music_guitar_rain_birds.wav        music    89%     1.7s  0.47/0.77/0.90   0.23/0.33/0.67 
music_phone_hold_music.wav         music    41%    10.6s  0.00/0.40/0.87   0.00/0.27/0.63   ✗
music_solo_female_ghana.wav        music     0%        —  0.00/0.07/0.17   0.00/0.03/0.13   ✗
music_solo_female_original.wav     music     7%    17.8s  0.00/0.13/0.47   0.00/0.07/0.27   ✗
music_solo_male_galicia.wav        music    15%     8.3s  0.07/0.30/0.53   0.03/0.20/0.37   ✗
music_speaker_distance.wav         music     3%    25.5s  0.10/0.27/0.43   0.10/0.23/0.40   ✗
noise_aircon_window.wav            noise   100%     1.7s  0.93/1.00/1.00   0.93/1.00/1.00   ✗
noise_applause_theatre_big.wav     noise     0%        —  0.00/0.00/0.00   0.00/0.00/0.00 
noise_applause_theatre_roaring.wav noise     0%        —  0.00/0.00/0.00   0.00/0.00/0.00 
noise_cafe_belgrade.wav            noise     0%        —  0.00/0.07/0.20   0.00/0.07/0.17 
noise_cafe_coffee_shop.wav         noise     7%     4.0s  0.00/0.00/0.23   0.00/0.00/0.23   ✗
noise_crowd_after_concert.wav      noise     0%        —  0.00/0.00/0.10   0.00/0.00/0.10 
noise_crowd_gig_encore_call.wav    noise     0%        —  0.00/0.00/0.07   0.00/0.00/0.07 
noise_desk_fan.wav                 noise   100%     2.6s  0.93/1.00/1.00   0.67/1.00/1.00   ✗
noise_en_speech.wav                noise     0%        —  0.00/0.00/0.10   0.00/0.00/0.07 
noise_en_street_interview.wav      noise     8%    35.3s  0.00/0.27/0.47   0.00/0.17/0.30   ✗
noise_ja_conversation.wav          noise     0%        —  0.00/0.00/0.00   0.00/0.00/0.00 
noise_ja_restaurant_tokyo.wav      noise     0%        —  0.00/0.00/0.03   0.00/0.00/0.03 
noise_ja_street_okinawa.wav        noise     0%        —  0.00/0.00/0.20   0.00/0.00/0.17 
noise_street_traffic.wav           noise     0%        —  0.00/0.00/0.10   0.00/0.00/0.10 
noise_tv_talk_show.wav             noise     0%        —  0.00/0.07/0.30   0.00/0.07/0.17 

17/30 clips judged right (music ≥ 80 % of the time, noise ≤ 5 %).
```

## Clips judged wrong (13)

"Clear chord" is the share of chord frames, after the first 3 seconds, in which the tracker reports a clear chord.

### Music that did not count as music (9)

| Clip | Judged music | What it is | What the tracker heard |
|---|---|---|---|
| `music_gig_garage_jazz.wav` | 0 % | Jazz-rock band heard from the street, phone recording | Clear chord in 3 % of frames |
| `music_solo_female_ghana.wav` | 0 % | Woman singing alone at a sewing machine | Clear chord in 9 % |
| `music_speaker_distance.wav` | 3 % | Beat-based music from a distant speaker | Clear chord in 27 % |
| `music_solo_female_original.wav` | 7 % | Woman singing alone | Clear chord in 17 % |
| `music_solo_male_galicia.wav` | 15 % | Man singing alone | Clear chord in 31 % |
| `music_gig_festival_electronic.wav` | 34 % | Walking between stages at a techno festival, phone recording | Clear chord in 42 % |
| `music_gig_holi_dhol.wav` | 40 % | Drum and singing in the street, phone recording | Clear chord in 39 % |
| `music_phone_hold_music.wav` | 41 % | Hold music through a telephone, a voice over part of it | Clear chord in 38 % |
| `music_gig_rock.wav` | 79 % | Rock concert, audience singing along, phone recording | Clear chord in 71 %; misses the 80 % limit by 1 point |

### Noise that counted as music (4)

| Clip | Judged music | What it is | What the tracker heard |
|---|---|---|---|
| `noise_aircon_window.wav` | 100 % | Window air conditioner | One "A♯ major" chord in 99 % of frames; the hum has steady tones at about 120, 240, 480 and 600 Hz |
| `noise_desk_fan.wav` | 100 % | Desk fan | "F♯ major" or "G major" in 99 % of frames; steady tones at about 94 and 188 Hz |
| `noise_en_street_interview.wav` | 8 % | English street interviews | Short false chords, first at 35 s; just over the 5 % limit |
| `noise_cafe_coffee_shop.wav` | 7 % | Quiet café | Short false chords, first at 4 s; just over the 5 % limit |

## For tuning

- **Machines hold a chord too well.** The median hold share is 1.00 for both the air conditioner and the fan. The highest median among the music clips is 0.60. An upper limit on hold, or a check that the chord ever changes, looks like it would separate them. Not tried here. Some music also peaks high (kora: 0.90 at the 90th percentile), so a limit has to look at a longer stretch than one 3 s window.
- **Solo singing and distant music rarely give a clear chord**, so lowering the thresholds alone may not be enough: the garage band and the Ghana singer have a median clear share of 0.00 and 0.07, no higher than several noise clips.
- **Volume is not the cause for the two quietest wrong music clips.** The garage band and the distant speaker gave the same verdict (0 % and 3 %) when made 18 dB louder.

## About the clips

- Audio: `music_gate_testset_audio/` in the project files, to be copied to the team's shared drive. Not in git. File, source, licence and content per clip: `data/music_gate_testset/manifest.csv`.
- All 30 are found recordings from Freesound (CC0, CC BY or CC BY-NC), not our own. The 5 phone-gig clips come from the live test set. Cut to 30–60 s from the 128 kbit/s previews, converted to mono.
- The final 30 were fixed before the gate was run, and none was swapped after seeing a result.
- Nobody has listened to the clips. Contents come from the uploaders' descriptions, checked with an audio tagging model (AST) and, for five talk clips, speech recognition. It confirmed English and German; Japanese was less certain, especially on the Okinawa street clip.
- Gaps against the wish list: no clip is confirmed to be a song from a smartphone speaker (the stand-ins are telephone hold music and a distant speaker), the crowd clips are from after a concert and an encore call rather than strictly between songs, and the TV talk show is German.
- With 1 to 5 clips per group, the group results show a direction, not a rate.

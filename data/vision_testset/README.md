# Vision test set (still images)

Images for measuring how well SeeSound finds **each performer, their instrument and where they stand**. **The images live on the team's shared drive, never in git.** This folder holds only the labels file and this guide.

## What to collect

- Frames from real gigs (phone video stills are ideal: that's what the app will see), from the audience's point of view.
- A mix: 1–6 performers, dark and bright stages, coloured lights, crowds in front, performers partly hidden (drummers!), close-ups and wide shots.
- Record the source and licence of every image. Own recordings need the performers' consent.
- Target for the first pass: **50 images, at least 150 performers**, with every instrument class appearing 5+ times.

## Labels file

One JSON file, e.g. `labels.json` (see `labels.example.json`). Boxes are `[x, y, w, h]` as **fractions of the image (0–1)**, measured from the top-left corner.

```json
{
  "version": 1,
  "images": [{
    "file": "gig01/frame_0001.jpg",
    "source": "own-recording", "license": "internal", "notes": "red light, crowd in front",
    "performers": [
      { "box": [0.05, 0.2, 0.2, 0.75], "instrument": "Electric guitar",
        "instrumentBox": [0.04, 0.5, 0.24, 0.18], "position": "left" },
      { "box": [0.45, 0.2, 0.15, 0.7], "instrument": null, "position": "center" }
    ],
    "looseInstruments": [{ "instrument": "Keyboard", "box": [0.7, 0.6, 0.25, 0.1] }]
  }]
}
```

| Field | Required | Meaning |
|---|---|---|
| `file` | yes | Path relative to the images folder on the shared drive |
| `performers[].box` | yes | The whole visible person |
| `performers[].instrument` | yes (may be `null`) | What they play: `Electric guitar`, `Acoustic guitar`, `Bass guitar`, `Drum kit`, `Keyboard`, `Violin`, `Cello`, `Saxophone`, `Trumpet`, `Microphone` (a singer with no instrument), or `null` |
| `performers[].instrumentBox` | recommended | Box around that instrument. Needed for instrument-detection scores and oracle mode, and to tell *detector* errors from *assignment* errors |
| `performers[].position` | recommended | `left`, `center` or `right`, as the **camera** sees it (split the image into equal thirds by the person's centre) |
| `looseInstruments` | optional | Instruments nobody is holding (a keyboard on a stand, a spare guitar). Without them, detecting those counts as a false alarm |
| `audience` | recommended for crowd shots | Boxes `[x, y, w, h]` around audience members who are clearly visible (heads in front, the front rows). Used to score the audience filter (*Audience removed*), to tell `audience` errors from `detector` errors, and fed in as people in oracle mode |

Crew and audience members you don't list in `audience` are not labelled; detecting them counts against person precision, on purpose.

**Fast way to label:** load the images in the lab, run the model, press **Answers → labels draft**, then fix the draft by hand (or in Label Studio / CVAT). Run `npm run eval:vision -- --labels labels.json --mode oracle --raw-in …` or load it in the lab to catch mistakes: the lab draws labels as green dashed boxes.

## Running the evaluation

```bash
# in the browser: npm run dev, then open http://localhost:5173/vision-lab.html

# from the command line (downloads the model once):
npm run eval:vision -- --labels labels.json --images /path/to/shared-drive/vision_testset --raw-out raw.json --out eval/vision/2026-12-09
# re-score with other settings in a second, without the model:
npm run eval:vision -- --labels labels.json --raw-in raw.json --set personThreshold=0.25
# test assignment and position only, with perfect boxes:
npm run eval:vision -- --labels labels.json --raw-in raw.json --mode oracle
```

## What the numbers mean

| Metric | Meaning |
|---|---|
| **Performer fully right** | Of all labelled performers: found, *and* right instrument, *and* right position. The headline number |
| Person precision / recall | Of the people found, how many are real performers / of the real performers, how many were found (box overlap ≥ 0.5) |
| Right instrument | For performers that were found: the instrument matches |
| Right position | For found performers with a labelled position |
| Audience removed | Of the labelled `audience` boxes, how many the filter removed |
| Count exact | Images where the number of performers is exactly right |
| Instrument detection P/R/F1 | Per class, instrument boxes alone (needs `instrumentBox` everywhere in the image) |

Every error also gets a **cause**, which says which stage to fix:

| Cause | Meaning | Where to look |
|---|---|---|
| `detector` | The model never found it | Model choice, prompts in `src/vision/classes.js`, more training data |
| `threshold` | Found, but scored below the threshold | `personThreshold` / `instrumentThreshold` |
| `nms` | Found, then removed as a duplicate | `nmsIou` |
| `assignment` | Instrument found, given to the wrong person | `src/vision/assign.js`, `personExpand`, `minAssociation` |
| `audience` | A performer removed as audience, or a labelled audience member kept as a performer | `src/vision/audience.js`, `audienceLine`, `belowStage` |
| `position` | Right person, wrong column | `src/vision/position.js` |
| `unknown` | No `instrumentBox` in the label, so the cause can't be traced | Add the box |

## Fine-tune / held-out split

`split.json` splits the 300 labelled concert frames **by source video**, so no video is in both parts: 181 frames from 6 videos for fine-tuning, 119 frames from 4 videos held out for testing. `labels.finetune.json` and `labels.test.json` hold the labels of each part (`labels.json` has all 300). Score only on the held-out part:

```bash
npm run eval:vision -- --labels data/vision_testset/labels.test.json --images /path/to/shared-drive/vision_testset_images --out eval/vision/<date>-heldout
```

Labelling conventions used: players whose instrument is hidden or not in the class list (upright bass, tuba, euphonium, clarinet, mallets, congas, a conductor) are labelled with `instrument: null`; crew are not labelled; in crowd shots every clearly visible audience member is boxed under `audience`.

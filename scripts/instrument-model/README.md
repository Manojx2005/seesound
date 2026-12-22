# Instrument model

A small trained layer that names the instrument families playing now (`src/sound/instrumentModel.js`, weights and
levels in `src/sound/instrumentModel.json`, ~26 KB). It adds no download: it reads the outputs of the two sound models
the app already runs, AST's 527 AudioSet logits and CLAP's 512 values. Until CLAP is loaded it uses AST alone.

One logistic regression per family. A family is listed from its own likelihood (`enter`): the lowest one at which at
least 85% of the training clips really have the instrument, and never under 0.4.

## Rebuilding

Keep every audio folder outside git.

```sh
# 1. OpenMIC-2018 (2.6 GB, CC BY 4.0, https://zenodo.org/records/1432913): unpack it, then list clips, one key per line.
# 2. Run the app's own models on each clip, clean and as a cheap phone microphone hears it (resumes where it stopped):
node scripts/instrument-model/extract.mjs <openmic-2018> <out> clean <clips.txt>
node scripts/instrument-model/extract.mjs <openmic-2018> <out> phone <clips.txt>
#    Optional: songs whose whole line-up is known. List them as "file|start seconds", extract them to their own folder
#    and add truth.json there: [{ "present": ["voice", "piano"], "part": "train" or "test", "artist": "..." }].
# 3. Fit, compare with the old fixed rule on artists it never saw, and write the model:
python scripts/instrument-model/fit.py <openmic-2018> <out> <clips.txt> --known <known out> --save src/sound/instrumentModel.json
```

## Credit

Trained on OpenMIC-2018: E. J. Humphrey, S. Durand and B. McFee, "OpenMIC-2018: An open dataset for multiple instrument
recognition", ISMIR 2018 (CC BY 4.0; clips from the Free Music Archive).

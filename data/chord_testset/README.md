# Chord test set

Ten short clips with known chords, for checking the chord colours in the 練習 tab (`eval/chord_eval.mjs`).
Results: `eval/reports/chords.md`.

- `make_clips.py` synthesizes the clips (Karplus–Strong guitar strums, electric piano, organ, optional bass and drums)
  from chord progressions written by hand in the script. No chart sites were used.
- `charts.json` is the answer key: for every chord, its symbol and start/end time in seconds.
- The audio is not in git (about 18 MB). It lives in `C:\Users\Turuu\manoj\chord_testset_audio\` (`studio/` and
  `phone_sim/`) and can be rebuilt with:

```
python data/chord_testset/make_clips.py <out dir>
for f in <out dir>/*.wav; do eval/phone_sim.sh "$f" <phone dir>/$(basename "$f"); done
```

Needs Python with numpy. The random strum noise can differ slightly between numpy versions; the chords and timing do not.

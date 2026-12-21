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

## Real-instrument clips (`real_charts.json`)

Seven takes of a real acoustic guitar from [GuitarSet](https://zenodo.org/records/3371780) (CC BY 4.0) that match charts 04, 05, 06, 07
and 09, two of them with a separately recorded singer (Freesound, CC BY 4.0) mixed in. `real_charts.json` is their answer key, taken from
GuitarSet's own chord annotations (`label` keeps the original). Audio: `C:\Users\Turuu\manoj\chord_testset_audio\real\` and
`real_phone_sim\`; details and results in `eval/reports/chords.md` (“Real instruments”).

To record our own phone versions of 5 charts (two with vocals), see [`docs/chord-recording-guide.mn.md`](../../docs/chord-recording-guide.mn.md).

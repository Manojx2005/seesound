# Instrument test set

234 clips of 10 s from [OpenMIC-2018](https://zenodo.org/records/1432913) (Humphrey, Durand and McFee, ISMIR 2018; dataset CC BY 4.0) for measuring the Listen panel's instrument list. Results: `eval/reports/instruments.md`.

**The audio never goes in git.** The dataset is CC BY, but each track keeps its own Creative Commons licence, often non-commercial or no-derivatives. Artist, title, licence and link are in the manifest.

- `openmic_map.json`: our 13 families → the 20 OpenMIC instruments. Percussion has no match.
- `manifest.csv`: `picked_for` and `role` say why a clip was drawn (`present` or `absent` for that family). `present` and `absent` list every instrument that listeners clearly confirmed (relevance ≥ 0.8) or ruled out (≤ 0.2). Anything not listed is unknown.

## Rebuild

1. Get `openmic-2018-aggregated-labels.csv` and `openmic-2018-metadata.csv` from the Zenodo archive.
2. Get `data/shard_test_0.parquet` from [CPJKU/openmic](https://huggingface.co/datasets/CPJKU/openmic) (609 MB).
3. With `eval/requirements.txt` and `pyarrow` installed:

```bash
python eval/build_instrument_testset.py --meta <csv folder> --parquet <shard> --audio-out <folder outside git>
```

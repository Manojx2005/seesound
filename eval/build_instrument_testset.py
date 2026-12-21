"""Pick a small instrument test set from OpenMIC-2018 for eval/instrument_eval.mjs.

For each of our families (data/instrument_testset/openmic_map.json) it draws, with a fixed seed and without
looking at any model score:
  - up to 10 "present" clips: listeners confirmed one of the family's OpenMIC instruments;
  - up to 10 "absent" clips: listeners confirmed that none of the family's OpenMIC instruments is there.
OpenMIC labels only 1 to 3 instruments per clip, so the "absent" clips are what makes precision measurable.

Usage (repo root; needs eval/requirements.txt plus pyarrow):
    python eval/build_instrument_testset.py --meta <openmic-2018 folder with the two CSVs> \
        --parquet <shard.parquet> [<shard.parquet> ...] --audio-out <folder outside git>

The parquet shards are the CPJKU/openmic copy on Hugging Face (same clips, 32 kHz MP3); labels and track
details come from the original CSVs. Writes manifest.csv (in git) and one 48 kHz mono WAV per clip (not in git).
"""
from __future__ import annotations

import argparse
import io
import json
import random
from pathlib import Path

import numpy as np
import pandas as pd

REPO = Path(__file__).resolve().parent.parent
OUT = REPO / "data" / "instrument_testset"
RATE = 48000  # a typical microphone rate; the app resamples to 16 kHz itself
PER_ROLE = 10
SEED = 2018
PRESENT, ABSENT = 0.8, 0.2  # OpenMIC relevance is 0..1; only clear answers are used


def load_labels(meta: Path) -> pd.DataFrame:
    """sample_key × instrument → relevance (NaN when nobody was asked). A few pairs were asked twice: averaged."""
    rows = pd.read_csv(meta / "openmic-2018-aggregated-labels.csv")
    return rows.groupby(["sample_key", "instrument"])["relevance"].mean().unstack()


def pick(keys_by_instrument: list[list[str]], artist: dict, used: set, rng: random.Random, n: int) -> list[str]:
    """Take turns between instruments; one clip per artist, never a clip that another family already took."""
    pools = [rng.sample(sorted(keys), len(keys)) for keys in keys_by_instrument]
    chosen, artists = [], set()
    while len(chosen) < n and any(pools):
        for pool in pools:
            while pool:
                key = pool.pop()
                if key in used or artist[key] in artists:
                    continue
                chosen.append(key)
                artists.add(artist[key])
                used.add(key)
                break
            if len(chosen) == n:
                break
    return chosen


def choose(labels: pd.DataFrame, families: dict, artist: dict) -> list[tuple[str, str, str]]:
    rng = random.Random(SEED)
    used: set = set()
    out = []
    pools = {}
    for family, instruments in families.items():
        if instruments:
            known = labels[instruments]
            absent = known.index[known.notna().all(axis=1) & (known.max(axis=1) <= ABSENT)]
            present = [list(labels.index[labels[i] >= PRESENT]) for i in instruments]
            pools[family] = (present, [list(absent)])
    # Scarcest "absent" pools first, so that common families do not use them up.
    for family in sorted(pools, key=lambda f: len(pools[f][1][0])):
        for role, pool in (("absent", pools[family][1]), ("present", pools[family][0])):
            out += [(key, family, role) for key in pick(pool, artist, used, rng, PER_ROLE)]
    return out


def main(argv=None):
    ap = argparse.ArgumentParser()
    ap.add_argument("--meta", type=Path, required=True)
    ap.add_argument("--parquet", type=Path, nargs="+", required=True)
    ap.add_argument("--audio-out", type=Path, required=True)
    args = ap.parse_args(argv)

    import librosa
    import pyarrow.parquet as pq
    import soundfile as sf

    families = json.loads((OUT / "openmic_map.json").read_text())["families"]
    available = {k for p in args.parquet for k in pq.read_table(p, columns=["filename"])["filename"].to_pylist()}
    labels = load_labels(args.meta)
    labels = labels[labels.index.isin(available)]
    tracks = pd.read_csv(args.meta / "openmic-2018-metadata.csv", low_memory=False).drop_duplicates("sample_key").set_index("sample_key")
    labels = labels[labels.index.isin(tracks.index)]
    picked = choose(labels, families, tracks["artist_name"].astype(str).to_dict())

    rows = []
    for key, family, role in picked:
        known = labels.loc[key].dropna()
        t = tracks.loc[key]
        rows.append({
            "clip_id": key, "file": f"{key}.wav", "picked_for": family, "role": role,
            "present": ";".join(known.index[known >= PRESENT]), "absent": ";".join(known.index[known <= ABSENT]),
            "artist": t["artist_name"], "title": t["track_title"], "license": t["license_url"], "source_url": t["track_url"],
        })
    pd.DataFrame(rows).to_csv(OUT / "manifest.csv", index=False)

    args.audio_out.mkdir(parents=True, exist_ok=True)
    todo = {key for key, _, _ in picked}
    for shard in args.parquet:
        for batch in pq.ParquetFile(shard).iter_batches(batch_size=64, columns=["filename", "mp3_bytes"]):
            for key, mp3 in zip(batch["filename"].to_pylist(), batch["mp3_bytes"]):
                if key in todo:
                    audio, rate = sf.read(io.BytesIO(mp3.as_py()), dtype="float32", always_2d=True)
                    mono = librosa.resample(audio.mean(axis=1), orig_sr=rate, target_sr=RATE)
                    sf.write(args.audio_out / f"{key}.wav", np.clip(mono, -1, 1), RATE, subtype="PCM_16")
                    todo.discard(key)
    counts = pd.DataFrame(rows).groupby(["picked_for", "role"]).size().unstack(fill_value=0)
    print(counts, f"\n{len(rows)} clips, {len(todo)} without audio")


if __name__ == "__main__":
    main()

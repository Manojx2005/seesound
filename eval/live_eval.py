"""Genre evaluation on the live-noise test set, compared with the studio test set.

Usage (from the repo root, Python env from eval/requirements.txt):

    python eval/live_eval.py --audio-root "D:/shared/live_testset"

The audio root is the shared drive's `live_testset/` folder; the manifest's `file` column is relative to it.
It reuses eval/genre_eval.py (same model, first 8 s, same family rule), so the numbers are directly
comparable with eval/reports/genre_per_clip.csv (the studio run).

Writes to eval/reports/live/: the usual genre_* reports for the live clips plus
live_vs_studio.csv (per family) and live_vs_studio.md (summary).
"""
from __future__ import annotations

import argparse
import json
import os
import shutil
import subprocess
import sys
import time
from pathlib import Path

import numpy as np
import pandas as pd

sys.path.insert(0, str(Path(__file__).resolve().parent))
import genre_eval as ge  # noqa: E402

REPO = Path(__file__).resolve().parent.parent
LIVE_COLUMNS = ["condition", "crowd_level", "device", "venue", "position", "distance_m"]
CROWD_LABELS = ["Crowd", "Cheering", "Applause", "Clapping", "Chatter",
                "Hubbub, speech noise, speech babble", "Whoop", "Yell"]


def load_clip(path: str) -> "np.ndarray":
    """First 8 s at 16 kHz mono. Phone apps save .m4a, which libsndfile can't read, so fall back to ffmpeg."""
    try:
        return ge.load_first_seconds(path)
    except Exception:
        if not shutil.which("ffmpeg"):
            raise RuntimeError(f"can't read {path}: install ffmpeg (Windows: winget install ffmpeg) or save it as WAV")
        pcm = subprocess.run(["ffmpeg", "-loglevel", "error", "-i", path, "-t", str(ge.CLIP_SECONDS), "-ac", "1",
                              "-ar", str(ge.SAMPLE_RATE), "-f", "f32le", "-"], check=True, capture_output=True).stdout
        return np.frombuffer(pcm, dtype=np.float32).copy()


def compare(live: pd.DataFrame, studio: pd.DataFrame, taxonomy: dict) -> pd.DataFrame:
    """Per family: studio top-1/top-3 vs live top-1/top-3, for each live condition."""
    names = taxonomy["family_names"]
    s = studio.groupby("true_family").agg(studio_n=("clip_id", "size"), studio_top1=("top1_correct", "mean"),
                                          studio_top3=("top3_correct", "mean"))
    rows = []
    for cond, g in live.groupby("condition"):
        lv = g.groupby("true_family").agg(live_n=("clip_id", "size"), live_top1=("top1_correct", "mean"),
                                          live_top3=("top3_correct", "mean"))
        t = lv.join(s, how="left").reset_index()
        t.insert(0, "condition", cond)
        rows.append(t)
    out = pd.concat(rows, ignore_index=True)
    out.insert(2, "family_name", out["true_family"].map(names))
    return out


def main(argv=None):
    ap = argparse.ArgumentParser()
    ap.add_argument("--manifest", default=REPO / "data" / "live_testset" / "manifest.csv")
    ap.add_argument("--audio-root", default=os.environ.get("LIVE_TESTSET_DIR", REPO / "data" / "live_testset"))
    ap.add_argument("--studio-per-clip", default=REPO / "eval" / "reports" / "genre_per_clip.csv")
    ap.add_argument("--out", default=REPO / "eval" / "reports" / "live")
    args = ap.parse_args(argv)

    taxonomy = ge.load_taxonomy(REPO / "data" / "taxonomy.json")
    manifest, warnings = ge.load_manifest(args.manifest, taxonomy, min_rows=10)
    for w in warnings:
        print("warning:", w)
    for c in LIVE_COLUMNS:
        if c not in manifest.columns:
            manifest[c] = ""
    manifest["condition"] = manifest["condition"].fillna("live").replace("", "live")
    manifest["path"] = ge.resolve_audio(manifest, args.audio_root)
    missing = manifest.loc[~manifest["path"].map(os.path.exists), "file"].tolist()
    if missing:
        sys.exit(f"{len(missing)} audio files not found under {args.audio_root}, e.g. {missing[:3]}")

    clf = ge.load_classifier()
    rows, raw = [], []
    t0 = time.time()
    for i, clip in enumerate(manifest.itertuples(index=False), 1):
        scores = ge.classify_clip(clf, load_clip(clip.path))
        row = {"clip_id": clip.clip_id, "source": clip.source, "true_genre": clip.true_genre,
               "true_family": clip.true_family, **{c: getattr(clip, c) for c in LIVE_COLUMNS}}
        row.update(ge.score_row(scores, taxonomy, clip.true_family, clip.true_genre))
        row["crowd_score"] = max(scores.get(k, 0.0) for k in CROWD_LABELS)
        rows.append(row)
        raw.append({"clip_id": clip.clip_id, **scores})
        print(f"{i}/{len(manifest)} {clip.clip_id}: {row['pred_family']} (true {clip.true_family})", flush=True)
    per_clip = pd.DataFrame(rows)

    out = Path(args.out)
    out.mkdir(parents=True, exist_ok=True)
    pd.DataFrame(raw).to_csv(out / "genre_raw_scores.csv", index=False, float_format="%.5f")
    meta = {"model": ge.MODEL_ID, "clip_seconds": ge.CLIP_SECONDS, "manifest_rows": len(manifest),
            "run_at": time.strftime("%Y-%m-%d %H:%M"), "seconds": round(time.time() - t0, 1)}
    # one set of the usual reports per condition (live, phone-sim, phone-gig ...)
    summaries = {}
    for cond, g in per_clip.groupby("condition"):
        summary = ge.summarize_results(g, taxonomy)
        summaries[cond] = summary
        ge.write_reports(g, summary, taxonomy, out / cond, {**meta, "condition": cond})
    per_clip.to_csv(out / "live_per_clip.csv", index=False, float_format="%.4f")

    studio = pd.read_csv(args.studio_per_clip)
    cmp = compare(per_clip, studio, taxonomy)
    cmp.to_csv(out / "live_vs_studio.csv", index=False, float_format="%.3f")
    # studio accuracy restricted to the families that the live set covers, so the comparison is fair
    fams = sorted(set(per_clip["true_family"]))
    st = studio[studio["true_family"].isin(fams)]
    lines = [f"Studio set, same {len(fams)} families: top-1 {st['top1_correct'].mean():.0%}, "
             f"top-3 {st['top3_correct'].mean():.0%} ({len(st)} clips, median top family score "
             f"{st['pred_family_score'].median():.3f}, {(st['pred_family_score'] < 0.05).mean():.0%} under the 0.05 'unclear' line)."]
    for cond, g in per_clip.groupby("condition"):
        lines.append(f"{cond}: top-1 {g['top1_correct'].mean():.0%}, top-3 {g['top3_correct'].mean():.0%} "
                     f"({len(g)} clips, median top family score {g['pred_family_score'].median():.3f}, "
                     f"{(g['pred_family_score'] < 0.05).mean():.0%} under the 0.05 'unclear' line, "
                     f"median crowd score {g['crowd_score'].median():.2f}, "
                     f"{int((g['music_score'] < 0.3).sum())} under the 0.3 Music threshold).")
    (out / "live_vs_studio.md").write_text("\n".join(f"- {l}" for l in lines) + "\n")
    (out / "live_metrics.json").write_text(json.dumps({**meta, "summaries": summaries}, indent=2, default=str))
    print("\n".join(lines))


if __name__ == "__main__":
    main()

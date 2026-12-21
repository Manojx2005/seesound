"""Hold-out check of the two genre fixes from eval/reports/ambient_and_unclear.md.

  1. Ambient x4: multiply the Ambient family score by 4 before ranking families (not in the app yet).
  2. Unclear rule: unclear when the top family is under 1.5x the runner-up, or the top score is under 0.03
     (already in src/genre/scoring.js since 2d4d265; the old rule was top score under 0.05).

Scored on clips that were NOT used to tune them: the hold-out clips in data/genre_testset/holdout_manifest.csv
(rows with role primary / extra-world) and the live-noise set (eval/reports/live/genre_raw_scores.csv).
The tuned 100-clip set is scored too, so the numbers can be compared with the original report.

Usage (from the repo root, Python env from eval/requirements.txt):

    # run the model on the hold-out clips (first 8 s, same as genre_eval.py), then score
    python eval/holdout_check.py --audio-root "<shared drive>/genre_testset"
    # or only re-score from eval/reports/holdout_raw_scores.csv (no model needed)
    python eval/holdout_check.py

Writes eval/reports/holdout_raw_scores.csv (with --audio-root), eval/reports/holdout_per_clip.csv and
eval/reports/holdout_metrics.json. The write-up is eval/reports/holdout_check.md.
"""
from __future__ import annotations

import argparse
import json
import os
import sys
from pathlib import Path

import numpy as np
import pandas as pd

sys.path.insert(0, str(Path(__file__).resolve().parent))
import genre_eval as ge  # noqa: E402

REPO = Path(__file__).resolve().parent.parent
REPORTS = REPO / "eval" / "reports"
AMBIENT_BOOST = 4.0
LEAD = 1.5
FLOOR = 0.03
OLD_FLOOR = 0.05


def score_clips(raw: pd.DataFrame, labels: dict[str, str], taxonomy: dict, boost: float) -> pd.DataFrame:
    """One row per clip: prediction with the given Ambient boost, and both unclear rules.

    The 0.03 / 0.05 floors use the unboosted top score, as in the app (topGenre.score is a raw genre score).
    The lead uses the (boosted) family scores, since that is what would be ranked."""
    rows = []
    for rec in raw.to_dict(orient="records"):
        cid = rec.pop("clip_id")
        fam = ge.family_scores(rec, taxonomy)
        top_raw = max(fam.values())
        fam = {k: v * (boost if k == "ambient" else 1.0) for k, v in fam.items()}
        order = sorted(taxonomy["family_ids"], key=lambda f: -fam[f])  # stable: taxonomy order on ties
        lead = fam[order[0]] / fam[order[1]] if fam[order[1]] > 0 else np.inf
        rows.append({
            "clip_id": cid, "true_family": labels[cid], "boost": boost, "pred_family": order[0],
            "pred_family_2": order[1], "correct": order[0] == labels[cid], "top_score": top_raw, "lead": lead,
            "music_score": rec.get(taxonomy["music_label"], 0.0),
            "unclear_old": top_raw < OLD_FLOOR, "unclear_new": (lead < LEAD) or (top_raw < FLOOR),
            **{f"fam_{k}": fam[k] for k in taxonomy["family_ids"]},
        })
    return pd.DataFrame(rows)


def unclear_stats(d: pd.DataFrame, col: str) -> dict:
    m = d[col]
    shown = d[~m]
    return {
        "clips": int(len(d)), "top1_correct": int(d["correct"].sum()), "unclear": int(m.sum()),
        "wrong_caught": int((m & ~d["correct"]).sum()), "wrong_total": int((~d["correct"]).sum()),
        "right_hidden": int((m & d["correct"]).sum()), "right_total": int(d["correct"].sum()),
        "shown": int(len(shown)), "shown_right": int(shown["correct"].sum()),
        "shown_wrong": int((~shown["correct"]).sum()),
        "accuracy_of_shown": float(shown["correct"].mean()) if len(shown) else None,
        "ambient_called": int((d["pred_family"] == "ambient").sum()),
        "false_ambient": int(((d["pred_family"] == "ambient") & (d["true_family"] != "ambient")).sum()),
        "false_ambient_shown": int(((shown["pred_family"] == "ambient") & (shown["true_family"] != "ambient")).sum()),
    }


def run_model(manifest: pd.DataFrame, audio_root: str) -> pd.DataFrame:
    clf = ge.load_classifier()
    raw = []
    for i, (cid, path) in enumerate(zip(manifest["clip_id"], ge.resolve_audio(manifest, audio_root)), 1):
        raw.append({"clip_id": cid, **ge.classify_clip(clf, ge.load_first_seconds(path))})
        print(f"{i}/{len(manifest)} {cid}", flush=True)
    return pd.DataFrame(raw)


def main(argv=None):
    ap = argparse.ArgumentParser()
    ap.add_argument("--audio-root", default=os.environ.get("GENRE_TESTSET_DIR"))
    ap.add_argument("--manifest", default=REPO / "data" / "genre_testset" / "holdout_manifest.csv")
    args = ap.parse_args(argv)

    taxonomy = ge.load_taxonomy(REPO / "data" / "taxonomy.json")
    manifest, warnings = ge.load_manifest(args.manifest, taxonomy, min_rows=1)
    for w in warnings:
        print("warning:", w)
    raw_path = REPORTS / "holdout_raw_scores.csv"
    if args.audio_root:
        raw = run_model(manifest, args.audio_root)
        raw.to_csv(raw_path, index=False, float_format="%.5f")
    else:
        raw = pd.read_csv(raw_path)

    tuned_raw = pd.read_csv(REPORTS / "genre_raw_scores.csv")
    tuned_lab = dict(pd.read_csv(REPO / "data" / "genre_testset" / "manifest.csv")[["clip_id", "true_family"]].values)
    live_raw = pd.read_csv(REPORTS / "live" / "genre_raw_scores.csv")
    live_pc = pd.read_csv(REPORTS / "live" / "live_per_clip.csv")
    live_lab = dict(live_pc[["clip_id", "true_family"]].values)
    live_cond = dict(live_pc[["clip_id", "condition"]].values)
    ho_lab = dict(manifest[["clip_id", "true_family"]].values)
    role = dict(manifest[["clip_id", "role"]].values)

    groups = {}
    per_clip = []
    for boost in (1.0, AMBIENT_BOOST):
        ho = score_clips(raw, ho_lab, taxonomy, boost)
        ho["set"] = "holdout:" + ho["clip_id"].map(role)
        lv = score_clips(live_raw, live_lab, taxonomy, boost)
        lv["set"] = "live:" + lv["clip_id"].map(live_cond)
        tu = score_clips(tuned_raw, tuned_lab, taxonomy, boost)
        tu["set"] = "tuned"
        per_clip += [ho, lv]
        prim = ho[ho["set"] == "holdout:primary"]
        new = ho[ho["set"].isin(["holdout:primary", "holdout:extra-world"])]
        sel = {
            "tuned_100": tu,
            "new_ambient_10": prim[prim["true_family"] == "ambient"],
            "new_world_5": prim[prim["true_family"] == "world"],
            "new_world_extra_4": ho[ho["set"] == "holdout:extra-world"],
            "new_15": prim,
            "new_19": new,
            "live_10": lv[lv["set"] == "live:live"],
            "phone_sim_10": lv[lv["set"] == "live:phone-sim"],
            "live_20": lv,
            "all_holdout_39": pd.concat([new, lv]),
        }
        for name, d in sel.items():
            groups[f"x{boost:g}/{name}"] = {"old_rule": unclear_stats(d, "unclear_old"),
                                            "new_rule": unclear_stats(d, "unclear_new")}
    pc = pd.concat(per_clip, ignore_index=True)
    pc.to_csv(REPORTS / "holdout_per_clip.csv", index=False, float_format="%.4f")
    (REPORTS / "holdout_metrics.json").write_text(json.dumps(groups, indent=2), encoding="utf-8")
    for k, v in groups.items():
        o, n = v["old_rule"], v["new_rule"]
        acc = lambda s: "n/a" if s["accuracy_of_shown"] is None else f"{s['accuracy_of_shown']:.0%}"
        print(f"{k:28s} top-1 {o['top1_correct']}/{o['clips']}, false Ambient {o['false_ambient']} | "
              f"<0.05: shown {o['shown_right']}/{o['shown']} ({acc(o)}) | "
              f"lead<1.5 or <0.03: shown {n['shown_right']}/{n['shown']} ({acc(n)}), "
              f"caught {n['wrong_caught']}/{n['wrong_total']} wrong, hid {n['right_hidden']}/{n['right_total']} right, "
              f"false Ambient shown {n['false_ambient_shown']}")


if __name__ == "__main__":
    main()

"""Baseline genre evaluation helpers, used by eval/genre_eval.ipynb.

The model part (load_classifier, classify_clip) needs transformers + torch.
Everything else (manifest checks, family scoring, reports) only needs
numpy, pandas, scikit-learn and matplotlib, so it can be tested without the model.
"""
from __future__ import annotations

import json
from pathlib import Path

import numpy as np
import pandas as pd

MODEL_ID = "MIT/ast-finetuned-audioset-10-10-0.4593"
SAMPLE_RATE = 16_000  # AST expects 16 kHz mono
CLIP_SECONDS = 8.0  # first 8 s of each clip
MANIFEST_COLUMNS = ["clip_id", "file", "source", "license", "true_genre", "true_family", "duration_s"]
MIN_ROWS = 60


# ---------------------------------------------------------------- taxonomy

def load_taxonomy(path: str | Path) -> dict:
    taxonomy = json.loads(Path(path).read_text(encoding="utf-8"))
    families = taxonomy["families"]
    return {
        "music_label": taxonomy.get("musicLabel", "Music"),
        "family_ids": [f["id"] for f in families],
        "family_names": {f["id"]: f["name"] for f in families},
        "family_genres": {f["id"]: list(f["genres"]) for f in families},
        "genre_to_family": {g: f["id"] for f in families for g in f["genres"]},
    }


# ---------------------------------------------------------------- manifest

def load_manifest(path: str | Path, taxonomy: dict, min_rows: int = MIN_ROWS) -> tuple[pd.DataFrame, list[str]]:
    """Read manifest.csv and return (dataframe, warnings). Raises on problems that make the run meaningless."""
    df = pd.read_csv(path, dtype={"clip_id": str, "file": str})
    missing = [c for c in MANIFEST_COLUMNS if c not in df.columns]
    if missing:
        raise ValueError(f"manifest is missing columns: {missing}")
    warnings = []
    if len(df) < min_rows:
        warnings.append(f"manifest has {len(df)} rows; the target is {min_rows}+")
    bad_family = sorted(set(df["true_family"]) - set(taxonomy["family_ids"]))
    if bad_family:
        raise ValueError(f"true_family values not in taxonomy.json: {bad_family}")
    bad_genre = df.loc[~df["true_genre"].isin(taxonomy["genre_to_family"]), "true_genre"].unique().tolist()
    if bad_genre:
        warnings.append(f"true_genre values that are not taxonomy labels (genre accuracy skips them): {bad_genre}")
    mismatch = df[df["true_genre"].map(taxonomy["genre_to_family"]).fillna(df["true_family"]) != df["true_family"]]
    if len(mismatch):
        warnings.append(f"{len(mismatch)} rows where true_genre belongs to a different family than true_family: "
                        f"{mismatch['clip_id'].tolist()}")
    dupes = df["clip_id"][df["clip_id"].duplicated()].tolist()
    if dupes:
        raise ValueError(f"duplicate clip_id values: {dupes}")
    return df, warnings


def resolve_audio(df: pd.DataFrame, audio_root: str | Path) -> pd.Series:
    """Absolute path of each clip (manifest paths are relative to the shared drive's genre_testset/ folder)."""
    root = Path(audio_root).expanduser()
    return df["file"].map(lambda f: str(root / f))


# ---------------------------------------------------------------- audio + model

def load_first_seconds(path: str | Path, seconds: float = CLIP_SECONDS, sr: int = SAMPLE_RATE) -> np.ndarray:
    """Mono float32 audio at `sr`, first `seconds` only."""
    import librosa

    audio, _ = librosa.load(str(path), sr=sr, mono=True, offset=0.0, duration=seconds)
    return audio.astype(np.float32)


def load_classifier(model_id: str = MODEL_ID, device: int | str | None = None):
    try:
        from transformers import pipeline  # type: ignore[import-not-found]
    except ImportError as exc:
        raise ImportError(
            "The genre classifier requires the optional 'transformers' and 'torch' dependencies."
        ) from exc

    return pipeline("audio-classification", model=model_id, device=device)


def classify_clip(classifier, audio: np.ndarray, sr: int = SAMPLE_RATE) -> dict[str, float]:
    """All 527 AudioSet labels with independent sigmoid scores (AudioSet is multi-label, as in the app)."""
    out = classifier({"raw": audio, "sampling_rate": sr}, top_k=None, function_to_apply="sigmoid")
    scores = {d["label"]: float(d["score"]) for d in out}
    n_labels = classifier.model.config.num_labels
    if len(scores) != n_labels:
        raise RuntimeError(f"expected {n_labels} labels, got {len(scores)}")
    return scores


# ---------------------------------------------------------------- scoring

def family_scores(scores: dict[str, float], taxonomy: dict) -> dict[str, float]:
    """A family is as strong as its strongest genre (same rule as src/genre/scoring.js rankFamilies)."""
    return {fid: max([0.0] + [scores.get(g, 0.0) for g in genres])
            for fid, genres in taxonomy["family_genres"].items()}


def score_row(scores: dict[str, float], taxonomy: dict, true_family: str, true_genre: str) -> dict:
    fam = family_scores(scores, taxonomy)
    # stable tie-break: taxonomy order, like Array.prototype.sort in the app
    order = sorted(taxonomy["family_ids"], key=lambda fid: -fam[fid])
    genre_labels = list(taxonomy["genre_to_family"])
    genres_ranked = sorted(genre_labels, key=lambda g: -scores.get(g, 0.0))
    row = {
        "music_score": scores.get(taxonomy["music_label"], 0.0),
        "pred_family": order[0],
        "pred_family_2": order[1],
        "pred_family_3": order[2],
        "pred_family_score": fam[order[0]],
        "true_family_score": fam.get(true_family, 0.0),
        "true_family_rank": order.index(true_family) + 1 if true_family in order else None,
        "top1_correct": order[0] == true_family,
        "top3_correct": true_family in order[:3],
        "pred_genre": genres_ranked[0],
        "pred_genre_score": scores.get(genres_ranked[0], 0.0),
        "genre_top1_correct": genres_ranked[0] == true_genre,
    }
    row.update({f"fam_{fid}": fam[fid] for fid in taxonomy["family_ids"]})
    return row


def summarize_results(per_clip: pd.DataFrame, taxonomy: dict, n_pairs: int = 3) -> dict:
    from sklearn.metrics import confusion_matrix

    ids = taxonomy["family_ids"]
    cm = confusion_matrix(per_clip["true_family"], per_clip["pred_family"], labels=ids)
    # most confused pairs, counting both directions (A heard as B + B heard as A)
    pairs = []
    for i in range(len(ids)):
        for j in range(i + 1, len(ids)):
            n = int(cm[i, j] + cm[j, i])
            if n:
                pairs.append({"family_a": ids[i], "family_b": ids[j], "a_as_b": int(cm[i, j]),
                              "b_as_a": int(cm[j, i]), "total": n})
    pairs.sort(key=lambda p: (-p["total"], ids.index(p["family_a"]), ids.index(p["family_b"])))
    present = [fid for fid in ids if (per_clip["true_family"] == fid).any()]
    per_family = (per_clip.groupby("true_family")
                  .agg(n=("clip_id", "size"), top1=("top1_correct", "mean"), top3=("top3_correct", "mean"))
                  .reindex(present).reset_index())
    known_genre = per_clip["true_genre"].isin(taxonomy["genre_to_family"])
    return {
        "n_clips": int(len(per_clip)),
        "top1_family_accuracy": float(per_clip["top1_correct"].mean()),
        "top3_family_accuracy": float(per_clip["top3_correct"].mean()),
        "top1_genre_accuracy": float(per_clip.loc[known_genre, "genre_top1_correct"].mean()) if known_genre.any() else None,
        "clips_below_music_threshold": int((per_clip["music_score"] < 0.3).sum()),
        "confusion_labels": ids,
        "confusion_matrix": cm.tolist(),
        "most_confused_pairs": pairs[:n_pairs],
        "per_family": per_family.to_dict(orient="records"),
    }


# ---------------------------------------------------------------- reports

def plot_confusion(summary: dict, taxonomy: dict, path: str | Path, title: str) -> None:
    import matplotlib
    matplotlib.use("Agg")
    import matplotlib.pyplot as plt

    ids = summary["confusion_labels"]
    cm = np.array(summary["confusion_matrix"])
    keep_rows = [i for i in range(len(ids)) if cm[i].sum() > 0]  # only families that are in the test set
    cm_rows = cm[keep_rows]
    with np.errstate(invalid="ignore", divide="ignore"):
        frac = np.nan_to_num(cm_rows / cm_rows.sum(axis=1, keepdims=True))
    names = [taxonomy["family_names"][fid] for fid in ids]

    fig, ax = plt.subplots(figsize=(1.0 + 0.75 * len(ids), 1.4 + 0.6 * len(keep_rows)), dpi=150)
    ax.imshow(frac, cmap="Blues", vmin=0, vmax=1, aspect="auto")
    for r, i in enumerate(keep_rows):
        for j in range(len(ids)):
            if cm[i, j]:
                ax.text(j, r, str(cm[i, j]), ha="center", va="center", fontsize=9,
                        color="white" if frac[r, j] > 0.55 else "#1a1a1a")
    ax.set_xticks(range(len(ids)), names, rotation=40, ha="right", fontsize=9)
    ax.set_yticks(range(len(keep_rows)), [names[i] for i in keep_rows], fontsize=9)
    ax.set_xlabel("Predicted family (top-1)")
    ax.set_ylabel("True family")
    ax.set_title(title, fontsize=10, loc="left")
    for side in ("top", "right"):
        ax.spines[side].set_visible(False)
    fig.tight_layout()
    fig.savefig(path)
    plt.close(fig)


def five_line_summary(summary: dict, per_clip: pd.DataFrame, taxonomy: dict, clip_seconds: float = CLIP_SECONDS) -> str:
    """Draft of the team-chat summary. Line 5 (the surprise) is picked automatically and should be checked by a person."""
    names = taxonomy["family_names"]
    pf = pd.DataFrame(summary["per_family"])
    pairs = summary["most_confused_pairs"]
    pair_text = "; ".join(f"{names[p['family_a']]} ↔ {names[p['family_b']]} ({p['total']})" for p in pairs) or "none"
    best = pf.sort_values(["top1", "n"], ascending=[False, False]).iloc[0]
    worst = pf.sort_values(["top1", "n"], ascending=[True, False]).iloc[0]
    sinks = per_clip.loc[~per_clip["top1_correct"], "pred_family"].value_counts()
    if len(sinks):
        sink, n_sink = sinks.index[0], int(sinks.iloc[0])
        n_wrong = int((~per_clip["top1_correct"]).sum())
        surprise = (f"{n_sink} of the {n_wrong} wrong answers were \"{names[sink]}\", "
                    f"so that family soaks up most mistakes.")
    else:
        surprise = "No top-1 mistakes at all, which is suspicious for a 60-clip set."
    return "\n".join([
        f"1. Baseline genre eval (AST AudioSet, first {clip_seconds:g} s, {summary['n_clips']} clips): "
        f"top-1 family accuracy {summary['top1_family_accuracy']:.0%}, top-3 {summary['top3_family_accuracy']:.0%}.",
        f"2. Most confused pairs: {pair_text}.",
        f"3. Best family: {names[best['true_family']]} ({best['top1']:.0%} top-1); "
        f"worst: {names[worst['true_family']]} ({worst['top1']:.0%} top-1).",
        f"4. Exact genre label right {summary['top1_genre_accuracy']:.0%} of the time; "
        f"{summary['clips_below_music_threshold']} clips scored under the app's 0.3 \"Music\" threshold.",
        f"5. Surprise: {surprise}",
    ])


def write_reports(per_clip: pd.DataFrame, summary: dict, taxonomy: dict, out_dir: str | Path,
                  meta: dict, clip_seconds: float = CLIP_SECONDS) -> dict[str, Path]:
    out = Path(out_dir)
    out.mkdir(parents=True, exist_ok=True)
    paths = {
        "per_clip": out / "genre_per_clip.csv",
        "metrics": out / "genre_metrics.json",
        "confusion_png": out / "genre_confusion.png",
        "confusion_csv": out / "genre_confusion.csv",
        "summary": out / "genre_summary.md",
    }
    per_clip.to_csv(paths["per_clip"], index=False, float_format="%.4f")
    paths["metrics"].write_text(json.dumps({**meta, **summary}, indent=2, default=str), encoding="utf-8")
    ids = summary["confusion_labels"]
    pd.DataFrame(summary["confusion_matrix"], index=ids, columns=ids).rename_axis("true\\pred").to_csv(paths["confusion_csv"])
    title = (f"Family confusion, {summary['n_clips']} clips, first {clip_seconds:g} s  "
             f"(top-1 {summary['top1_family_accuracy']:.0%}, top-3 {summary['top3_family_accuracy']:.0%})")
    plot_confusion(summary, taxonomy, paths["confusion_png"], title)
    paths["summary"].write_text(five_line_summary(summary, per_clip, taxonomy, clip_seconds) + "\n", encoding="utf-8")
    return paths

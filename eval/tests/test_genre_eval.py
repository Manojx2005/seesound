"""Tests for eval/genre_eval.py that need no model, audio or network.

Run from the project root:  python -m pytest eval/tests
Needs: numpy, pandas, scikit-learn, matplotlib, pytest
"""
from __future__ import annotations

import json
import sys
from pathlib import Path

import numpy as np
import pandas as pd
import pytest

ROOT = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(ROOT / "eval"))

import genre_eval as ge  # noqa: E402

TAXONOMY_PATH = ROOT / "data" / "taxonomy.json"
MANIFEST_PATH = ROOT / "data" / "genre_testset" / "manifest.csv"


@pytest.fixture(scope="module")
def tax():
    return ge.load_taxonomy(TAXONOMY_PATH)


def write_manifest(tmp_path, rows, columns=None):
    columns = columns or ge.MANIFEST_COLUMNS + ["notes"]
    df = pd.DataFrame(rows, columns=columns)
    path = tmp_path / "manifest.csv"
    df.to_csv(path, index=False)
    return path


def clip(clip_id, genre, family, file=None):
    return [clip_id, file or f"x/{clip_id}.wav", "GTZAN", "research-only", genre, family, 30.0, ""]


# ---------------------------------------------------------------- taxonomy

def test_load_taxonomy_reads_families_in_order(tax):
    raw = json.loads(TAXONOMY_PATH.read_text(encoding="utf-8"))
    assert tax["music_label"] == "Music"
    assert tax["family_ids"] == [f["id"] for f in raw["families"]]
    assert tax["family_names"]["jazz"] == "Jazz & Blues"
    assert tax["genre_to_family"]["Blues"] == "jazz"
    assert tax["genre_to_family"]["Heavy metal"] == "rock"
    # each genre belongs to exactly one family
    n_genres = sum(len(g) for g in tax["family_genres"].values())
    assert len(tax["genre_to_family"]) == n_genres


def test_load_taxonomy_defaults_music_label(tmp_path):
    path = tmp_path / "t.json"
    path.write_text(json.dumps({"families": [{"id": "a", "name": "A", "genres": ["G"]}]}))
    assert ge.load_taxonomy(path)["music_label"] == "Music"


# ---------------------------------------------------------------- manifest

def test_real_manifest_loads_without_warnings(tax):
    df, warnings = ge.load_manifest(MANIFEST_PATH, tax)
    assert warnings == []
    assert len(df) >= ge.MIN_ROWS
    assert df["clip_id"].is_unique
    # ids like "00005" must stay strings, not become numbers
    assert df["clip_id"].map(type).eq(str).all()


def test_manifest_missing_column_raises(tmp_path, tax):
    cols = [c for c in ge.MANIFEST_COLUMNS if c != "duration_s"]
    path = write_manifest(tmp_path, [clip("c1", "Jazz", "jazz")[:6] + [""]], columns=cols + ["notes"])
    with pytest.raises(ValueError, match="duration_s"):
        ge.load_manifest(path, tax)


def test_manifest_unknown_family_raises(tmp_path, tax):
    path = write_manifest(tmp_path, [clip("c1", "Jazz", "jazzz")])
    with pytest.raises(ValueError, match="jazzz"):
        ge.load_manifest(path, tax, min_rows=1)


def test_manifest_duplicate_clip_id_raises(tmp_path, tax):
    path = write_manifest(tmp_path, [clip("c1", "Jazz", "jazz"), clip("c1", "Blues", "jazz")])
    with pytest.raises(ValueError, match="duplicate clip_id"):
        ge.load_manifest(path, tax, min_rows=1)


def test_manifest_warnings(tmp_path, tax):
    path = write_manifest(tmp_path, [
        clip("c1", "Jazz", "jazz"),
        clip("c2", "jazz", "jazz"),  # not a taxonomy label
        clip("c3", "Techno", "rock"),  # genre of another family
    ])
    _, warnings = ge.load_manifest(path, tax)
    text = "\n".join(warnings)
    assert "3 rows; the target is 60+" in text
    assert "['jazz']" in text
    assert "1 rows where true_genre belongs to a different family" in text and "c3" in text


def test_resolve_audio_joins_root(tmp_path, tax):
    df = pd.DataFrame({"file": ["gtzan/jazz/jazz.00005.wav", "fma_small/001/001482.mp3"]})
    paths = ge.resolve_audio(df, tmp_path)
    assert paths.tolist() == [str(tmp_path / "gtzan/jazz/jazz.00005.wav"), str(tmp_path / "fma_small/001/001482.mp3")]


# ---------------------------------------------------------------- scoring

def test_family_scores_takes_max_genre(tax):
    fam = ge.family_scores({"Techno": 0.2, "House music": 0.7, "Jazz": 0.1, "Speech": 0.9}, tax)
    assert fam["electronic"] == 0.7
    assert fam["jazz"] == 0.1
    assert fam["rock"] == 0.0
    assert set(fam) == set(tax["family_ids"])


def test_score_row_correct_prediction(tax):
    row = ge.score_row({"Music": 0.9, "Jazz": 0.6, "Blues": 0.3, "Rock music": 0.4, "Country": 0.2}, tax, "jazz", "Jazz")
    assert row["music_score"] == 0.9
    assert (row["pred_family"], row["pred_family_2"], row["pred_family_3"]) == ("jazz", "rock", "folk")
    assert row["top1_correct"] and row["top3_correct"]
    assert row["true_family_rank"] == 1
    assert row["pred_genre"] == "Jazz" and row["genre_top1_correct"]
    assert row["fam_jazz"] == 0.6


def test_score_row_wrong_but_in_top3(tax):
    row = ge.score_row({"Disco": 0.8, "Pop music": 0.5, "Funk": 0.6, "Techno": 0.1}, tax, "pop", "Pop music")
    assert row["pred_family"] == "urban"
    assert row["pred_family_2"] == "pop"
    assert not row["top1_correct"] and row["top3_correct"]
    assert row["true_family_rank"] == 2
    assert row["true_family_score"] == 0.5
    assert row["pred_genre"] == "Disco" and not row["genre_top1_correct"]


def test_score_row_ties_follow_taxonomy_order(tax):
    # nothing scores, so every family ties at 0 and the order is the taxonomy order (like the JS app)
    row = ge.score_row({}, tax, "vocal", "Vocal music")
    ids = tax["family_ids"]
    assert [row["pred_family"], row["pred_family_2"], row["pred_family_3"]] == ids[:3]
    assert row["true_family_rank"] == ids.index("vocal") + 1
    assert not row["top3_correct"]
    assert row["music_score"] == 0.0


def per_clip_frame(tax, cases):
    """cases: list of (clip_id, true_family, true_genre, scores)."""
    rows = []
    for clip_id, fam, genre, scores in cases:
        rows.append({"clip_id": clip_id, "true_family": fam, "true_genre": genre,
                     **ge.score_row(scores, tax, fam, genre)})
    return pd.DataFrame(rows)


@pytest.fixture()
def small_run(tax):
    return per_clip_frame(tax, [
        ("a", "jazz", "Jazz", {"Music": 0.9, "Jazz": 0.8}),
        ("b", "jazz", "Blues", {"Music": 0.9, "Country": 0.5, "Blues": 0.4}),  # jazz heard as folk
        ("c", "folk", "Country", {"Music": 0.2, "Blues": 0.6, "Country": 0.3}),  # folk heard as jazz
        ("d", "rock", "Heavy metal", {"Music": 0.8, "Heavy metal": 0.9}),
        ("e", "pop", "not-a-label", {"Music": 0.8, "Pop music": 0.7}),
    ])


def test_summarize_results(small_run, tax):
    s = ge.summarize_results(small_run, tax)
    assert s["n_clips"] == 5
    assert s["top1_family_accuracy"] == pytest.approx(3 / 5)
    assert s["top3_family_accuracy"] == pytest.approx(1.0)
    # "not-a-label" is skipped for genre accuracy: a, d right; b, c wrong
    assert s["top1_genre_accuracy"] == pytest.approx(2 / 4)
    assert s["clips_below_music_threshold"] == 1
    assert s["confusion_labels"] == tax["family_ids"]
    cm = np.array(s["confusion_matrix"])
    assert cm.sum() == 5 and np.trace(cm) == 3
    ids = tax["family_ids"]
    assert cm[ids.index("jazz"), ids.index("folk")] == 1
    assert cm[ids.index("folk"), ids.index("jazz")] == 1
    assert s["most_confused_pairs"] == [
        {"family_a": "jazz", "family_b": "folk", "a_as_b": 1, "b_as_a": 1, "total": 2}]
    per_family = {r["true_family"]: r for r in s["per_family"]}
    assert set(per_family) == {"jazz", "folk", "rock", "pop"}
    assert per_family["jazz"]["n"] == 2 and per_family["jazz"]["top1"] == pytest.approx(0.5)
    # per_family keeps taxonomy order
    assert [r["true_family"] for r in s["per_family"]] == [f for f in ids if f in per_family]


def test_summarize_results_no_known_genres(tax):
    run = per_clip_frame(tax, [("a", "jazz", "??", {"Jazz": 0.5})])
    assert ge.summarize_results(run, tax)["top1_genre_accuracy"] is None


def test_most_confused_pairs_sorted_and_limited(tax):
    cases = [(f"u{i}", "pop", "Pop music", {"Disco": 0.9}) for i in range(3)]
    cases += [("r1", "rock", "Rock music", {"Pop music": 0.9})]
    cases += [("e1", "electronic", "Techno", {"Ambient music": 0.9})]
    s = ge.summarize_results(per_clip_frame(tax, cases), tax, n_pairs=2)
    assert [(p["family_a"], p["family_b"], p["total"]) for p in s["most_confused_pairs"]] == [
        ("pop", "urban", 3), ("pop", "rock", 1)]


# ---------------------------------------------------------------- reports

def test_five_line_summary(small_run, tax):
    s = ge.summarize_results(small_run, tax)
    text = ge.five_line_summary(s, small_run, tax)
    lines = text.split("\n")
    assert [line[:3] for line in lines] == ["1. ", "2. ", "3. ", "4. ", "5. "]
    assert "5 clips" in lines[0] and "top-1 family accuracy 60%" in lines[0] and "top-3 100%" in lines[0]
    assert "Jazz & Blues ↔ Country & Folk (2)" in lines[1]
    assert "Exact genre label right 50%" in lines[3] and "1 clips scored under" in lines[3]
    assert "2 wrong answers" in lines[4]


def test_five_line_summary_without_mistakes(tax):
    run = per_clip_frame(tax, [("a", "jazz", "Jazz", {"Music": 0.9, "Jazz": 0.8})])
    s = ge.summarize_results(run, tax)
    text = ge.five_line_summary(s, run, tax)
    assert "Most confused pairs: none." in text
    assert "No top-1 mistakes" in text


def test_write_reports(tmp_path, small_run, tax):
    s = ge.summarize_results(small_run, tax)
    paths = ge.write_reports(small_run, s, tax, tmp_path / "out", meta={"model": ge.MODEL_ID})
    for p in paths.values():
        assert p.exists() and p.stat().st_size > 0
    metrics = json.loads(paths["metrics"].read_text(encoding="utf-8"))
    assert metrics["model"] == ge.MODEL_ID
    assert metrics["n_clips"] == 5
    cm = pd.read_csv(paths["confusion_csv"], index_col=0)
    assert cm.index.tolist() == tax["family_ids"] and cm.columns.tolist() == tax["family_ids"]
    assert cm.values.tolist() == s["confusion_matrix"]
    assert pd.read_csv(paths["per_clip"])["clip_id"].tolist() == list("abcde")
    assert paths["confusion_png"].read_bytes()[:8] == b"\x89PNG\r\n\x1a\n"
    assert paths["summary"].read_text(encoding="utf-8").count("\n") == 5


# ---------------------------------------------------------------- model wrapper (fake classifier)

class FakeClassifier:
    def __init__(self, labels, n_labels=None):
        self.labels = labels
        self.model = type("M", (), {"config": type("C", (), {"num_labels": n_labels or len(labels)})()})()
        self.calls = []

    def __call__(self, inputs, **kwargs):
        self.calls.append((inputs, kwargs))
        return [{"label": label, "score": score} for label, score in self.labels.items()]


def test_classify_clip_uses_sigmoid_and_all_labels():
    fake = FakeClassifier({"Music": 0.9, "Jazz": 0.4})
    audio = np.zeros(16_000, dtype=np.float32)
    assert ge.classify_clip(fake, audio) == {"Music": 0.9, "Jazz": 0.4}
    inputs, kwargs = fake.calls[0]
    assert inputs["sampling_rate"] == ge.SAMPLE_RATE
    assert kwargs == {"top_k": None, "function_to_apply": "sigmoid"}


def test_classify_clip_rejects_missing_labels():
    with pytest.raises(RuntimeError, match="expected 527 labels, got 1"):
        ge.classify_clip(FakeClassifier({"Music": 0.9}, n_labels=527), np.zeros(10, dtype=np.float32))

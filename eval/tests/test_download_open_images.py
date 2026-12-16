"""Tests for the pure helpers in scripts/download_open_images.py (no FiftyOne or download needed)."""

import importlib.util
from pathlib import Path

import pytest

REPO = Path(__file__).resolve().parents[2]
_spec = importlib.util.spec_from_file_location("download_open_images", REPO / "scripts" / "download_open_images.py")
doi = importlib.util.module_from_spec(_spec)
_spec.loader.exec_module(doi)


def test_parses_the_real_class_table():
    classes = doi.parse_classes((REPO / "data" / "instrument_classes.md").read_text(encoding="utf-8"))
    assert len(classes) == 12
    assert classes[0] == {"id": 0, "name": "microphone", "oi_name": "Microphone", "mid": "/m/0hg7b"}
    by_name = {c["name"]: c for c in classes}
    assert by_name["keyboard"]["oi_name"] == "Musical keyboard"  # not Computer keyboard
    assert by_name["flute"]["id"] == 11
    # Rows of the "Considered and left out" table must not leak in.
    assert "Computer keyboard" not in [c["oi_name"] for c in classes]


def test_parse_rejects_missing_section():
    with pytest.raises(ValueError):
        doi.parse_classes("# nothing here")


def _fake_images():
    images = {}
    for i in range(1000):
        images[f"common{i:04d}"] = ["guitar"] * (1 + i % 3)
    for i in range(30):
        images[f"rare{i:02d}"] = ["guitar", "flute"]  # flute is the rarest class in these
    return images


def test_split_is_deterministic_and_covers_every_image():
    images = _fake_images()
    a = doi.stratified_split(images, ["guitar", "flute"], seed=51)
    b = doi.stratified_split(dict(reversed(list(images.items()))), ["guitar", "flute"], seed=51)
    assert a == b
    assert set(a) == set(images)
    assert set(a.values()) == {"train", "val", "test"}


def test_rare_class_lands_in_every_split_at_about_the_ratio():
    images = _fake_images()
    a = doi.stratified_split(images, ["guitar", "flute"], (0.8, 0.1, 0.1), seed=51)
    rare = [a[k] for k in images if k.startswith("rare")]
    assert rare.count("train") == 24 and rare.count("val") == 3 and rare.count("test") == 3


def test_tiny_group_still_gets_val_and_test():
    a = doi.stratified_split({"x": ["flute"], "y": ["flute"], "z": ["flute"]}, ["flute"], seed=1)
    assert sorted(a.values()) == ["test", "train", "val"]


def test_bad_fractions_rejected():
    with pytest.raises(ValueError):
        doi.stratified_split({"x": ["a"]}, ["a"], (0.8, 0.3, 0.1))


def test_counts_and_card():
    classes = [
        {"id": 0, "name": "guitar", "oi_name": "Guitar", "mid": "/m/0342h"},
        {"id": 1, "name": "flute", "oi_name": "Flute", "mid": "/m/0l14j_"},
    ]
    images = {"a": ["guitar", "guitar", "flute"], "b": ["guitar"], "c": ["flute"]}
    assignment = {"a": "train", "b": "val", "c": "test"}
    counts = doi.count_split(images, assignment, ["guitar", "flute"])
    assert counts["train"] == {
        "images": 1, "boxes": 3,
        "classes": {"guitar": {"images": 1, "boxes": 2}, "flute": {"images": 1, "boxes": 1}},
    }
    assert counts["test"]["classes"]["guitar"] == {"images": 0, "boxes": 0}

    meta = {
        "date": "2026-12-15", "split_desc": "x", "max_samples_desc": "none", "group_of_desc": "kept",
        "depiction_desc": "kept", "dropped_images": 0, "export_dir_name": "yolo", "origin": {},
        "cli_args": "--out D:/oi",
    }
    card = doi.render_card(classes, counts, meta)
    assert "| 0 | guitar | Guitar | 2 (1) | 1 (1) | 0 (0) | 3 | 2 |" in card
    assert "| **total** | **3** | **5** | |" in card
    assert "python scripts/download_open_images.py --out D:/oi" in card

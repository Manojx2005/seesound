"""Tests for the parts of the bench that need no GPU or model download."""
from __future__ import annotations

import json
from pathlib import Path

import pytest

from seesound_bench.cache import detection, make_cache, write_cache
from seesound_bench.labels import load_classes, parse_classes
from seesound_bench.registry import BY_KEY, GROUPS, MODELS, select
from seesound_bench.run import image_path, label_files


def test_classes_come_from_the_shared_json():
    classes = load_classes()
    assert classes.person == "Person"
    assert "Electric guitar" in classes.instruments
    assert classes.prompts["a photo of a bass guitar"] == "Bass guitar"
    assert classes.from_vocabulary("objects365", "Drum") == "Drum kit"
    assert classes.from_vocabulary("objects365", "Keyboard") is None  # a computer keyboard in Objects365
    assert classes.from_vocabulary("coco", "person") == "Person"
    assert classes.from_vocabulary("nope", "person") is None


@pytest.mark.parametrize(
    ("phrase", "expected"),
    [("person", "Person"), ("Bass Guitar", "Bass guitar"), ("electric guitar guitar", "Electric guitar"), ("a drum kit", "Drum kit"), ("banana", None)],
)
def test_grounding_phrases_map_back_to_classes(phrase, expected):
    assert load_classes().from_noun(phrase) == expected


def test_parse_classes_builds_prompt_map():
    data = {"person": {"name": "P", "prompts": ["p1"]}, "instruments": [{"name": "I", "prompts": ["i1", "i2"]}], "vocabularies": {}}
    classes = parse_classes(data)
    assert classes.names == ("P", "I")
    assert classes.prompt_list() == ["p1", "i1", "i2"]
    assert classes.noun_list() == ["p", "i"]


def test_detection_rounds_and_rejects_bad_numbers():
    det = detection("Person", 0.123456789, 1.234, 2, 3, 4)
    assert det == {"label": "Person", "score": 0.12346, "box": {"xmin": 1.23, "ymin": 2.0, "xmax": 3.0, "ymax": 4.0}}
    with pytest.raises(ValueError):
        detection("Person", float("nan"), 0, 0, 1, 1)


def test_cache_matches_the_js_format(tmp_path: Path):
    cache = make_cache("m/id", "key", 0.04, "cuda", {"a.jpg": {"width": 10, "height": 5, "raw": [], "ms": 3.0}})
    assert cache["version"] == 1 and cache["modelId"] == "m/id" and cache["images"]["a.jpg"]["width"] == 10
    with pytest.raises(ValueError, match="b.jpg"):
        make_cache("m", "k", 0.04, "cpu", {"b.jpg": {"width": 0, "height": 5, "raw": []}})
    target = tmp_path / "sub" / "raw-key.json"
    write_cache(target, cache)
    assert json.loads(target.read_text(encoding="utf-8")) == cache
    assert not target.with_suffix(".tmp").exists()


def test_registry_keys_are_unique_and_groups_work():
    assert len(BY_KEY) == len(MODELS)
    assert set(GROUPS["coco"]) | set(GROUPS["objects365"]) | set(GROUPS["open-vocab"]) == set(GROUPS["all"])
    picked = select(["dfine-s-obj365", "objects365"])
    assert picked[0].key == "dfine-s-obj365" and len(picked) == len(GROUPS["objects365"])
    with pytest.raises(ValueError, match="unknown model"):
        select(["gpt-vision"])


def test_image_paths_cannot_leave_the_folder(tmp_path: Path):
    assert image_path(tmp_path, "gig/a.jpg") == (tmp_path / "gig" / "a.jpg").resolve()
    with pytest.raises(ValueError, match="outside"):
        image_path(tmp_path, "../secret.jpg")


def test_label_files_reads_the_labels(tmp_path: Path):
    labels = tmp_path / "labels.json"
    labels.write_text(json.dumps({"version": 1, "images": [{"file": "a.jpg", "performers": []}, {"performers": []}]}), encoding="utf-8")
    assert label_files(labels) == ["a.jpg"]
    labels.write_text(json.dumps({"version": 1, "images": []}), encoding="utf-8")
    with pytest.raises(ValueError, match="no images"):
        label_files(labels)


def test_summaries_keep_earlier_runs():
    from seesound_bench.run import merge_summaries

    previous = {"models": [{"key": "a", "ok": True}, {"key": "b", "ok": False}]}
    merged = merge_summaries(previous, [{"key": "b", "ok": True}, {"key": "c", "ok": True}])
    assert merged == [{"key": "a", "ok": True}, {"key": "b", "ok": True}, {"key": "c", "ok": True}]
    assert merge_summaries(None, [{"key": "x"}]) == [{"key": "x"}]

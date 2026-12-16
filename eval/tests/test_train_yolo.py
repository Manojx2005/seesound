"""Tests for the pure helpers in scripts/train_yolo.py and the --person helpers of download_open_images.py.
No Ultralytics, GPU or images needed."""

import importlib.util
import json
import sys
from pathlib import Path

import pytest

REPO = Path(__file__).resolve().parents[2]


def _load(name: str):
    spec = importlib.util.spec_from_file_location(name, REPO / "scripts" / f"{name}.py")
    module = importlib.util.module_from_spec(spec)
    sys.modules[name] = module  # dataclasses look the module up while it loads
    spec.loader.exec_module(module)
    return module


ty = _load("train_yolo")
doi = _load("download_open_images")

NAMES = ["microphone", "guitar", "drum", "keyboard", "piano", "violin", "cello", "saxophone",
         "trumpet", "trombone", "accordion", "flute", "person"]


# --- download_open_images --person ---------------------------------------------------------

def test_with_person_appends_person_last_and_keeps_instrument_ids():
    classes = doi.parse_classes((REPO / "data" / "instrument_classes.md").read_text(encoding="utf-8"))
    out = doi.with_person(classes)
    assert [c["id"] for c in out] == list(range(13))
    assert out[-1]["name"] == "person"
    assert out[:12] == classes
    assert len(classes) == 12  # input not changed
    assert doi.with_person(out) == out  # adding twice is a no-op


def test_rename_map_folds_every_people_label_into_person():
    classes = doi.with_person(doi.parse_classes((REPO / "data" / "instrument_classes.md").read_text(encoding="utf-8")))
    mapping = doi.oi_rename_map(classes)
    assert {mapping[n] for n in ("Person", "Man", "Woman", "Boy", "Girl")} == {"person"}
    assert mapping["Musical keyboard"] == "keyboard"
    assert "Person" not in doi.oi_rename_map(classes[:12])


# --- dataset.yaml --------------------------------------------------------------------------

def test_read_names_accepts_map_and_list():
    assert ty.read_names("names:\n  0: microphone\n  1: guitar\n") == ["microphone", "guitar"]
    assert ty.read_names("names: [microphone, guitar]\n") == ["microphone", "guitar"]
    with pytest.raises(ValueError):
        ty.read_names("path: x\n")
    with pytest.raises(ValueError):
        ty.read_names("names:\n  0: a\n  2: b\n")


def test_dataset_yaml_round_trips_names():
    text = ty.dataset_yaml("/data/c", {"train": "images/train", "val": "images/val"}, NAMES)
    assert ty.read_names(text) == NAMES
    assert "test:" not in text


def test_labels_dir_for_replaces_the_last_images_folder():
    assert ty.labels_dir_for(Path("/d/images/yolo/images/train")) == Path("/d/images/yolo/labels/train")
    with pytest.raises(ValueError):
        ty.labels_dir_for(Path("/d/train"))


# --- rare-class repeats ----------------------------------------------------------------------

def test_repeat_factors_lift_rare_classes_and_leave_common_ones():
    images = {f"m{i}": {"microphone"} for i in range(98)}
    images.update({"f0": {"flute"}, "f1": {"flute", "microphone"}})
    r = ty.repeat_factors(images, threshold=0.05)
    assert r["m0"] == 1.0
    assert r["f0"] == pytest.approx((0.05 / 0.02) ** 0.5)  # flute in 2% of images
    assert r["f1"] == r["f0"]  # an image takes its rarest class's factor
    assert ty.repeat_factors(images, threshold=0.5, max_repeat=3)["f0"] == 3  # capped
    assert ty.repeat_factors({}) == {}
    assert ty.repeat_factors({"bg": set()})["bg"] == 1.0  # background images kept once


def test_expand_by_repeat_is_seeded_and_close_to_the_factors():
    factors = {f"i{n}": 2.5 for n in range(400)}
    a, b = ty.expand_by_repeat(factors, seed=1), ty.expand_by_repeat(factors, seed=1)
    assert a == b
    assert 900 < len(a) < 1100  # 400 x 2.5 = 1000 on average
    assert all(2 <= a.count(img) <= 3 for img in factors)


# --- concert frames ------------------------------------------------------------------------

def test_concert_boxes_maps_people_instruments_loose_and_audience():
    image = {
        "file": "gig01/f1.jpg",
        "performers": [
            {"box": [0.1, 0.2, 0.2, 0.6], "instrument": "Bass guitar", "instrumentBox": [0.1, 0.5, 0.2, 0.1]},
            {"box": [0.5, 0.2, 0.2, 0.6], "instrument": None},
            {"box": [0.8, 0.1, 0.1, 0.5], "instrument": "Microphone"},  # no instrumentBox: person only
        ],
        "looseInstruments": [{"instrument": "Drum kit", "box": [0.4, 0.6, 0.2, 0.3]}],
        "audience": [[0.0, 0.9, 0.1, 0.2]],  # runs off the bottom: clipped
    }
    rows = ty.concert_boxes(image, NAMES)
    by_class = [NAMES[r[0]] for r in rows]
    assert by_class == ["person", "guitar", "person", "person", "drum", "person"]
    assert rows[0][1:] == pytest.approx((0.2, 0.5, 0.2, 0.6))  # top-left xywh -> centre xywh
    assert rows[-1][1:] == pytest.approx((0.05, 0.95, 0.1, 0.1))


def test_concert_boxes_without_person_class_keeps_only_instruments():
    image = {"performers": [{"box": [0.1, 0.1, 0.2, 0.2], "instrument": "Violin", "instrumentBox": [0.1, 0.1, 0.1, 0.1]}]}
    rows = ty.concert_boxes(image, NAMES[:12])
    assert [r[0] for r in rows] == [NAMES.index("violin")]


def test_every_concert_instrument_in_the_real_labels_has_a_class():
    labels = json.loads((REPO / "data" / "vision_testset" / "labels.json").read_text(encoding="utf-8"))
    used = {p["instrument"] for im in labels["images"] for p in im["performers"] if p["instrument"]}
    used |= {loose["instrument"] for im in labels["images"] for loose in im.get("looseInstruments", [])}
    assert used <= set(ty.CONCERT_TO_CLASS)
    assert set(ty.CONCERT_TO_CLASS.values()) <= set(NAMES)


def test_split_by_video_never_splits_a_video_and_fills_every_split():
    videos = [f"v{i}" for i in range(10)]
    assignment = ty.split_by_video(videos * 3, seed=51)  # repeated frames from the same videos
    assert set(assignment) == set(videos)
    counts = {s: list(assignment.values()).count(s) for s in ty.SPLITS}
    assert counts["val"] >= 1 and counts["test"] >= 1 and counts["train"] >= 6
    assert ty.split_by_video(videos, seed=51) == assignment  # seeded
    assert set(ty.split_by_video(["a", "b"]).values()) == {"train"}  # too few to hold any out


def test_video_of_uses_the_folder():
    assert ty.video_of("dvids_950420/t0041.61s.jpg") == "dvids_950420"
    assert ty.video_of("gig\\f1.jpg") == "gig"
    assert ty.video_of("single.jpg") == "single"


# --- report --------------------------------------------------------------------------------

def test_render_report_lists_every_class_and_the_weakest():
    meta = {"stage": "finetune", "date": "2026-12-16", "data": "d/dataset.yaml", "weights": "w/best.pt",
            "imgsz": 640, "map50": 0.5, "map": 0.3, "speed_ms": 4.2}
    text = ty.render_report(NAMES[:4], {"microphone": 0.8, "guitar": 0.2, "drum": 0.5}, {"microphone": 0.5}, meta)
    assert "**50.0**" in text and "4.2 ms/image" in text
    assert "| keyboard | – | – |" in text
    assert "Weakest classes | guitar, drum, microphone" in text


def test_parse_args_defaults():
    args = ty.parse_args(["finetune", "--data", "d.yaml", "--weights", "best.pt"])
    assert (args.stage, args.imgsz, args.balance) == ("finetune", 640, None)
    assert ty.STAGES["finetune"].freeze == 10 and ty.STAGES["pretrain"].balance


def test_a_stage_with_its_own_learning_rate_names_its_optimizer():
    # optimizer="auto" makes Ultralytics ignore lr0 (found in a smoke run), so the two must go together.
    for preset in ty.STAGES.values():
        assert preset.lr0 is None or preset.optimizer != "auto"

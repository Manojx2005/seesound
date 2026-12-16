#!/usr/bin/env python3
"""Train SeeSound's stage detector (YOLO nano: people + 12 instruments) and export it for the browser.

Why: on the 100 concert frames, the zero-shot detector (OWL-ViT) gets 18% of performers fully
right, but 83% with the true boxes (eval/vision/2026-12-15/). The detector is the weak link,
and at 411 ms per image it is also too slow for a phone. A small trained detector fixes both.

Steps (run from the repo root; needs a GPU for 1 and 3, e.g. a CUDA PC, Colab or Kaggle):

  pip install ultralytics onnx onnxruntime pyyaml

  # 0. Open Images with people kept on the instrument images (see data/dataset_card.md)
  python scripts/download_open_images.py --out <drive>/open_images --person

  # 1. Pre-train on Open Images. Rare classes (flute, trombone...) are repeated so they are
  #    not drowned out by microphone, guitar and drum.
  python scripts/train_yolo.py pretrain --data <drive>/open_images/yolo/dataset.yaml --device 0

  # 2. Turn the labelled concert frames into a YOLO dataset, split by video so no video is in
  #    two splits. Class names and ids are copied from the Open Images dataset.
  python scripts/train_yolo.py prepare-concert --labels data/vision_testset/labels.json \
      --images <drive>/vision_testset --names-from <drive>/open_images/yolo/dataset.yaml \
      --out <drive>/concert_yolo

  # 3. Fine-tune on concert frames (lower learning rate, backbone frozen).
  python scripts/train_yolo.py finetune --data <drive>/concert_yolo/dataset.yaml \
      --weights runs/seesound/pretrain/weights/best.pt --device 0

  # 4. Export ONNX for the browser (ONNX Runtime Web), plus an int8 copy for phones.
  python scripts/train_yolo.py export --weights runs/seesound/finetune/weights/best.pt --int8

Each training run ends with a test-split report in eval/vision/yolo/ (per-class AP, speed).
Images and weights stay on the shared drive or in runs/, never in git.
"""

from __future__ import annotations

import argparse
import json
import random
import shutil
import sys
from dataclasses import dataclass
from datetime import date
from pathlib import Path

REPO_ROOT = Path(__file__).resolve().parent.parent
REPORT_DIR = REPO_ROOT / "eval" / "vision" / "yolo"
RUNS_DIR = REPO_ROOT / "runs" / "seesound"
SPLITS = ("train", "val", "test")
PERSON = "person"

# Concert labels (data/vision_testset/README.md) -> Open Images class names (data/instrument_classes.md).
CONCERT_TO_CLASS = {
    "Electric guitar": "guitar",
    "Acoustic guitar": "guitar",
    "Bass guitar": "guitar",
    "Guitar": "guitar",
    "Drum kit": "drum",
    "Keyboard": "keyboard",
    "Piano": "piano",
    "Violin": "violin",
    "Cello": "cello",
    "Saxophone": "saxophone",
    "Trumpet": "trumpet",
    "Trombone": "trombone",
    "Accordion": "accordion",
    "Flute": "flute",
    "Microphone": "microphone",
}


@dataclass(frozen=True)
class StagePreset:
    model: str
    epochs: int
    lr0: float | None  # None: Ultralytics default
    freeze: int | None  # layers to freeze (10 = the backbone)
    balance: bool  # repeat images of rare classes
    # Ultralytics' optimizer="auto" silently ignores lr0, so a stage with its own lr0 must name the optimizer.
    optimizer: str = "auto"
    warmup_epochs: float = 3.0


STAGES = {
    "pretrain": StagePreset(model="yolo11n.pt", epochs=100, lr0=None, freeze=None, balance=True),
    "finetune": StagePreset(model="", epochs=60, lr0=0.0005, freeze=10, balance=False, optimizer="AdamW", warmup_epochs=1.0),
}


# --------------------------------------------------------------------------
# Pure helpers (no Ultralytics needed; tested in eval/tests/test_train_yolo.py)
# --------------------------------------------------------------------------


def read_names(yaml_text: str) -> list[str]:
    """Class names from a YOLO dataset.yaml, in id order. Accepts `names` as a list or an {id: name} map."""
    import yaml

    names = (yaml.safe_load(yaml_text) or {}).get("names")
    if isinstance(names, dict):
        ids = sorted(int(k) for k in names)
        if ids != list(range(len(ids))):
            raise ValueError(f"class ids must be 0..N-1, got {ids}")
        return [str(names[i] if i in names else names[str(i)]) for i in ids]
    if isinstance(names, list) and names:
        return [str(n) for n in names]
    raise ValueError("dataset.yaml has no 'names'")


def dataset_yaml(root: Path | str, splits: dict[str, str], names: list[str]) -> str:
    """A YOLO dataset.yaml. splits maps 'train'/'val'/'test' to a folder or list file (relative to root, or absolute)."""
    import yaml

    doc = {"path": str(root), **{s: splits[s] for s in SPLITS if s in splits}, "names": dict(enumerate(names))}
    return yaml.safe_dump(doc, sort_keys=False, allow_unicode=True)


def repeat_factors(image_classes: dict[str, set[str]], threshold: float = 0.05, max_repeat: float = 4.0) -> dict[str, float]:
    """Repeat-factor sampling (Gupta et al., LVIS 2019).

    A class in fraction f of the images gets r = max(1, sqrt(threshold / f)); an image is repeated by the
    largest r among its classes, capped at max_repeat. Common classes stay at 1.
    """
    n = len(image_classes)
    if n == 0:
        return {}
    seen: dict[str, int] = {}
    for classes in image_classes.values():
        for c in classes:
            seen[c] = seen.get(c, 0) + 1
    class_r = {c: max(1.0, (threshold / (k / n)) ** 0.5) for c, k in seen.items()}
    return {
        img: min(max_repeat, max((class_r[c] for c in classes), default=1.0))
        for img, classes in image_classes.items()
    }


def expand_by_repeat(factors: dict[str, float], seed: int = 0) -> list[str]:
    """Each image floor(r) times, plus once more with probability r - floor(r). Seeded and sorted, so reproducible."""
    rng = random.Random(seed)
    out: list[str] = []
    for img in sorted(factors):
        r = factors[img]
        whole = int(r)
        out.extend([img] * (whole + (1 if rng.random() < r - whole else 0)))
    return out


def labels_dir_for(images_dir: Path) -> Path:
    """YOLO's rule: labels sit where the last 'images' folder is replaced by 'labels'."""
    parts = list(images_dir.parts)
    if "images" not in parts:
        raise ValueError(f"no 'images' folder in {images_dir}")
    i = len(parts) - 1 - parts[::-1].index("images")
    return Path(*parts[:i], "labels", *parts[i + 1:])


def _yolo_box(box: list[float]) -> tuple[float, float, float, float] | None:
    """[x, y, w, h] from the top-left (fractions) -> (cx, cy, w, h), clipped to the image. None if empty."""
    x, y, w, h = (float(v) for v in box)
    x0, y0 = max(0.0, x), max(0.0, y)
    x1, y1 = min(1.0, x + w), min(1.0, y + h)
    if x1 - x0 <= 1e-4 or y1 - y0 <= 1e-4:
        return None
    return ((x0 + x1) / 2, (y0 + y1) / 2, x1 - x0, y1 - y0)


def concert_boxes(image: dict, names: list[str]) -> list[tuple[int, float, float, float, float]]:
    """YOLO rows (class id, cx, cy, w, h) for one labels.json image.

    Performers and audience become 'person' (if that class exists); instrument boxes, held or loose,
    are mapped through CONCERT_TO_CLASS. Labels with no matching class are skipped.
    """
    ids = {n: i for i, n in enumerate(names)}
    rows: list[tuple[int, float, float, float, float]] = []

    def add(class_name: str | None, box: list[float] | None) -> None:
        if class_name not in ids or not box:
            return
        yb = _yolo_box(box)
        if yb:
            rows.append((ids[class_name], *yb))

    for p in image.get("performers", []):
        add(PERSON, p.get("box"))
        add(CONCERT_TO_CLASS.get(p.get("instrument") or ""), p.get("instrumentBox"))
    for loose in image.get("looseInstruments", []):
        add(CONCERT_TO_CLASS.get(loose.get("instrument") or ""), loose.get("box"))
    for box in image.get("audience", []):
        add(PERSON, box)
    return rows


def video_of(file: str) -> str:
    """The video (group) an image comes from: its folder, e.g. 'gig01/frame_0001.jpg' -> 'gig01'."""
    parts = file.replace("\\", "/").split("/")
    return parts[0] if len(parts) > 1 else Path(file).stem


def split_by_video(videos: list[str], fractions: tuple[float, float, float] = (0.7, 0.15, 0.15), seed: int = 51) -> dict[str, str]:
    """Video -> 'train' | 'val' | 'test'. Whole videos only, so near-identical frames never leak across splits.
    With 3+ videos, val and test each get at least one."""
    unique = sorted(set(videos))
    random.Random(seed).shuffle(unique)
    n = len(unique)
    n_test = max(1, round(n * fractions[2])) if n >= 3 else 0
    n_val = max(1, round(n * fractions[1])) if n >= 3 else 0
    order = ["test"] * n_test + ["val"] * n_val + ["train"] * (n - n_test - n_val)
    return dict(zip(unique, order))


def render_report(names: list[str], ap50: dict[str, float], ap: dict[str, float], meta: dict) -> str:
    """Markdown test report: overall and per-class AP, the weakest classes, and speed."""
    def fmt(v: float | None) -> str:
        return "–" if v is None else f"{100 * v:.1f}"

    scored = [n for n in names if n in ap50]
    weakest = sorted(scored, key=lambda n: ap50[n])[:3]
    lines = [
        f"# YOLO detector: {meta['stage']} ({meta['date']})",
        "",
        f"Generated by `scripts/train_yolo.py {meta['stage']}`. Test split of `{meta['data']}`.",
        "",
        "| | |",
        "|---|---|",
        f"| Weights | `{meta['weights']}` |",
        f"| Image size | {meta['imgsz']} |",
        f"| **mAP50** | **{fmt(meta['map50'])}** |",
        f"| mAP50-95 | {fmt(meta['map'])} |",
        f"| Speed (inference, this machine) | {meta['speed_ms']:.1f} ms/image |",
        f"| Weakest classes | {', '.join(weakest) if weakest else '–'} |",
        "",
        "## Per class (AP, %)",
        "",
        "| Class | AP50 | AP50-95 |",
        "|---|---:|---:|",
        *[f"| {n} | {fmt(ap50.get(n))} | {fmt(ap.get(n))} |" for n in names],
        "",
        "– = no boxes of that class in the test split.",
        "",
        "Compare with the browser baseline (OWL-ViT, `eval/vision/2026-12-15/report.md`): run `npm run eval:vision`",
        "on the same held-out frames once the exported model is wired into the vision lab.",
        "",
    ]
    return "\n".join(lines)


# --------------------------------------------------------------------------
# Commands
# --------------------------------------------------------------------------


def _label_classes(labels_dir: Path, names: list[str]) -> dict[str, set[str]]:
    """Image stem -> class names in its YOLO label file."""
    out: dict[str, set[str]] = {}
    for txt in sorted(labels_dir.glob("*.txt")):
        ids = {int(line.split()[0]) for line in txt.read_text().splitlines() if line.strip()}
        out[txt.stem] = {names[i] for i in ids if 0 <= i < len(names)}
    return out


def _balanced_yaml(data: Path, out_dir: Path, seed: int) -> Path:
    """Write a train list with rare-class images repeated, and a dataset.yaml that uses it."""
    import yaml

    doc = yaml.safe_load(data.read_text(encoding="utf-8"))
    names = read_names(data.read_text(encoding="utf-8"))
    root = Path(doc.get("path") or data.parent)
    if not root.is_absolute():
        root = (data.parent / root).resolve()
    train_images = (root / doc["train"]).resolve()
    labels_dir = labels_dir_for(train_images)
    image_files = {p.stem: p for p in train_images.glob("*") if p.suffix.lower() in {".jpg", ".jpeg", ".png"}}
    classes = _label_classes(labels_dir, names)
    factors = repeat_factors({stem: classes.get(stem, set()) for stem in image_files})
    listing = [str(image_files[stem]) for stem in expand_by_repeat(factors, seed)]

    out_dir.mkdir(parents=True, exist_ok=True)
    list_file = out_dir / "train_balanced.txt"
    list_file.write_text("\n".join(listing) + "\n", encoding="utf-8")
    splits = {"train": str(list_file), "val": str((root / doc["val"]).resolve())}
    if doc.get("test"):
        splits["test"] = str((root / doc["test"]).resolve())
    balanced = out_dir / "dataset_balanced.yaml"
    balanced.write_text(dataset_yaml(root, splits, names), encoding="utf-8")
    print(f"Balanced train list: {len(image_files):,} images -> {len(listing):,} entries ({list_file})")
    return balanced


def cmd_prepare_concert(args: argparse.Namespace) -> None:
    labels = json.loads(args.labels.read_text(encoding="utf-8"))
    names = read_names(args.names_from.read_text(encoding="utf-8"))
    if PERSON not in names:
        print("Note: no 'person' class in --names-from, so performers and audience are not labelled. "
              "Re-run download_open_images.py with --person to train one detector for both.")
    images = labels["images"]
    missing = [im["file"] for im in images if not (args.images / im["file"]).is_file()]
    if missing:
        sys.exit(f"{len(missing)} images not found under {args.images}, e.g. {missing[:3]}")

    videos = [video_of(im["file"]) for im in images]
    if args.split_file and args.split_file.is_file():
        given = json.loads(args.split_file.read_text(encoding="utf-8"))
        assignment = {v: s for s in SPLITS for v in given.get(s, [])}
        unassigned = sorted(set(videos) - set(assignment))
        if unassigned:
            sys.exit(f"videos missing from {args.split_file}: {unassigned}")
    else:
        assignment = split_by_video(videos, seed=args.seed)

    for s in SPLITS:
        (args.out / "images" / s).mkdir(parents=True, exist_ok=True)
        (args.out / "labels" / s).mkdir(parents=True, exist_ok=True)
    counts = {s: {"images": 0, "boxes": 0} for s in SPLITS}
    for im, video in zip(images, videos):
        split = assignment[video]
        src = args.images / im["file"]
        stem = im["file"].replace("\\", "/").rsplit(".", 1)[0].replace("/", "__")
        shutil.copy2(src, args.out / "images" / split / f"{stem}{src.suffix.lower()}")
        rows = concert_boxes(im, names)
        (args.out / "labels" / split / f"{stem}.txt").write_text(
            "".join(f"{c} {x:.6f} {y:.6f} {w:.6f} {h:.6f}\n" for c, x, y, w, h in rows), encoding="utf-8"
        )
        counts[split]["images"] += 1
        counts[split]["boxes"] += len(rows)

    splits = {s: f"images/{s}" for s in SPLITS}
    (args.out / "dataset.yaml").write_text(dataset_yaml(args.out.resolve(), splits, names), encoding="utf-8")
    split_videos = {s: sorted(v for v, a in assignment.items() if a == s) for s in SPLITS}
    (args.out / "split.json").write_text(json.dumps(split_videos, indent=2), encoding="utf-8")
    for s in SPLITS:
        print(f"{s}: {counts[s]['images']} images, {counts[s]['boxes']} boxes, videos {split_videos[s]}")
    print(f"Dataset: {args.out / 'dataset.yaml'}  (split saved to split.json; pass it back with --split-file to reuse)")


def _test_report(model, data: Path, stage: str, weights: Path, imgsz: int, device: str | None, report_dir: Path) -> Path:
    names = read_names(data.read_text(encoding="utf-8"))
    results = model.val(data=str(data), split="test", imgsz=imgsz, device=device, plots=False)
    box = results.box
    idx = [int(i) for i in box.ap_class_index]
    ap50 = {names[i]: float(v) for i, v in zip(idx, box.ap50)}
    ap = {names[i]: float(v) for i, v in zip(idx, box.ap)}
    meta = {
        "stage": stage, "date": date.today().isoformat(), "data": data.as_posix(), "weights": weights.as_posix(),
        "imgsz": imgsz, "map50": float(box.map50), "map": float(box.map), "speed_ms": float(results.speed["inference"]),
    }
    report_dir.mkdir(parents=True, exist_ok=True)
    report = report_dir / f"{meta['date']}-{stage}.md"
    report.write_text(render_report(names, ap50, ap, meta), encoding="utf-8")
    return report


def cmd_train(args: argparse.Namespace) -> None:
    from ultralytics import YOLO

    preset = STAGES[args.stage]
    weights = args.weights or preset.model
    if not weights:
        sys.exit("finetune needs --weights (the pretrain run's best.pt)")
    data = args.data.resolve()
    run_dir = args.runs_dir / args.name
    balance = preset.balance if args.balance is None else args.balance
    train_data = _balanced_yaml(data, run_dir / "data", args.seed) if balance else data

    options = dict(
        data=str(train_data), epochs=args.epochs or preset.epochs, imgsz=args.imgsz, batch=args.batch,
        device=args.device, seed=args.seed, project=str(args.runs_dir), name=args.name, exist_ok=True,
        patience=args.patience, workers=args.workers, cos_lr=True,
        optimizer=preset.optimizer, warmup_epochs=preset.warmup_epochs,
    )
    if preset.lr0 is not None:
        options["lr0"] = preset.lr0
    if preset.freeze is not None:
        options["freeze"] = preset.freeze
    model = YOLO(weights)
    model.train(**options)

    best = run_dir / "weights" / "best.pt"
    report = _test_report(YOLO(str(best)), data, args.stage, best, args.imgsz, args.device, args.report_dir)
    print(f"\nBest weights: {best}\nTest report: {report}")


def cmd_export(args: argparse.Namespace) -> None:
    from ultralytics import YOLO

    onnx_path = Path(YOLO(str(args.weights)).export(format="onnx", imgsz=args.imgsz, opset=17, simplify=True, dynamic=False))
    print(f"ONNX: {onnx_path} ({onnx_path.stat().st_size / 1e6:.1f} MB)")
    if args.int8:
        from onnxruntime.quantization import QuantType, quantize_dynamic

        int8_path = onnx_path.with_name(f"{onnx_path.stem}_int8.onnx")
        quantize_dynamic(str(onnx_path), str(int8_path), weight_type=QuantType.QUInt8)
        print(f"int8: {int8_path} ({int8_path.stat().st_size / 1e6:.1f} MB). Check its mAP before shipping it.")


def parse_args(argv: list[str] | None = None) -> argparse.Namespace:
    p = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    sub = p.add_subparsers(dest="command", required=True)

    for stage in STAGES:
        t = sub.add_parser(stage, help=f"{stage} the detector")
        t.set_defaults(func=cmd_train, stage=stage)
        t.add_argument("--data", type=Path, required=True, help="YOLO dataset.yaml")
        t.add_argument("--weights", default=None, help=f"Start weights (default: {STAGES[stage].model or 'required'})")
        t.add_argument("--name", default=stage, help=f"Run name under runs/seesound/ (default: {stage})")
        t.add_argument("--epochs", type=int, default=None, help=f"Default {STAGES[stage].epochs}")
        t.add_argument("--imgsz", type=int, default=640, help="Training size; try 480 if phones are too slow (default 640)")
        t.add_argument("--batch", type=int, default=-1, help="Batch size; -1 picks one that fits the GPU (default)")
        t.add_argument("--device", default=None, help="'0' for the first GPU, 'cpu', or 'mps' (default: auto)")
        t.add_argument("--patience", type=int, default=20, help="Stop after this many epochs without improvement")
        t.add_argument("--workers", type=int, default=8, help="Data loader workers")
        t.add_argument("--seed", type=int, default=51)
        t.add_argument("--runs-dir", type=Path, default=RUNS_DIR, help="Where runs go (default: runs/seesound, git-ignored)")
        t.add_argument("--report-dir", type=Path, default=REPORT_DIR, help="Where the test report goes (default: eval/vision/yolo)")
        t.add_argument("--balance", action=argparse.BooleanOptionalAction, default=None,
                       help=f"Repeat rare-class images (default: {'on' if STAGES[stage].balance else 'off'})")

    c = sub.add_parser("prepare-concert", help="labels.json concert frames -> YOLO dataset, split by video")
    c.set_defaults(func=cmd_prepare_concert)
    c.add_argument("--labels", type=Path, default=REPO_ROOT / "data" / "vision_testset" / "labels.json")
    c.add_argument("--images", type=Path, required=True, help="Folder the labels' file paths are relative to (shared drive)")
    c.add_argument("--names-from", type=Path, required=True, help="The Open Images dataset.yaml, so class ids match")
    c.add_argument("--out", type=Path, required=True, help="Output folder (shared drive)")
    c.add_argument("--split-file", type=Path, default=None, help="JSON {train|val|test: [videos]} to reuse a split")
    c.add_argument("--seed", type=int, default=51)

    e = sub.add_parser("export", help="best.pt -> ONNX (and int8) for ONNX Runtime Web")
    e.set_defaults(func=cmd_export)
    e.add_argument("--weights", type=Path, required=True)
    e.add_argument("--imgsz", type=int, default=640)
    e.add_argument("--int8", action="store_true", help="Also write a dynamically quantised int8 copy (about 4x smaller)")
    return p.parse_args(argv)


def main(argv: list[str] | None = None) -> None:
    args = parse_args(argv)
    args.func(args)


if __name__ == "__main__":
    main()

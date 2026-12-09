"""Run detectors on the labelled images, on the GPU, and save each one's raw
output as raw-<key>.json (the format npm run eval:vision / compare:vision and
the lab's "Load saved output" read).

  uv run python -m seesound_bench.run --labels labels.json --images <folder> --models all --out out/
  uv run python -m seesound_bench.run --list
"""
from __future__ import annotations

import argparse
import gc
import json
import logging
import sys
import time
from pathlib import Path

from PIL import Image

from .cache import make_cache, write_cache
from .models.base import RAW_THRESHOLD, ModelSpec
from .registry import GROUPS, MODELS, select

log = logging.getLogger("bench")


def image_path(images_dir: Path, file: str) -> Path:
    """The image for a label's "file", refusing paths that leave the images folder."""
    root = images_dir.resolve()
    full = (root / file).resolve()
    if root not in full.parents:
        raise ValueError(f'"{file}" is outside the images folder')
    return full


def label_files(labels_path: Path) -> list[str]:
    data = json.loads(labels_path.read_text(encoding="utf-8"))
    files = [image["file"] for image in data.get("images", []) if isinstance(image, dict) and image.get("file")]
    if not files:
        raise ValueError(f"no images listed in {labels_path}")
    return files


def _sync(device: str) -> None:
    if device == "cuda":
        import torch

        torch.cuda.synchronize()


def run_model(spec: ModelSpec, files: list[str], images_dir: Path, device: str) -> tuple[dict, dict]:
    """Load one model, warm it up, then time every image. Returns (cache, summary)."""
    start = time.perf_counter()
    detector = spec.make()
    detector.load(device)
    load_s = time.perf_counter() - start
    images = {f: Image.open(image_path(images_dir, f)).convert("RGB") for f in files}
    detector.detect(images[files[0]])  # warm-up: the first call is always slow
    entries = {}
    for file, image in images.items():
        _sync(device)
        t0 = time.perf_counter()
        raw = detector.detect(image)
        _sync(device)
        entries[file] = {"width": image.width, "height": image.height, "raw": raw, "ms": round((time.perf_counter() - t0) * 1000, 1)}
    cache = make_cache(spec.model_id, spec.key, RAW_THRESHOLD, device, entries)
    times = [e["ms"] for e in entries.values()]
    summary = {"key": spec.key, "ok": True, "loadSeconds": round(load_s, 1), "meanMs": round(sum(times) / len(times), 1), "detections": sum(len(e["raw"]) for e in entries.values())}
    return cache, summary


def _free_gpu(device: str) -> None:
    gc.collect()
    if device == "cuda":
        import torch

        torch.cuda.empty_cache()


def merge_summaries(previous: dict | None, current: list[dict]) -> list[dict]:
    """Keep earlier runs' results (e.g. with --skip-existing); this run's entries replace same-key ones."""
    by_key = {m["key"]: m for m in (previous or {}).get("models", [])}
    by_key.update({m["key"]: m for m in current})
    return list(by_key.values())


def pick_device(requested: str) -> str:
    if requested != "auto":
        return requested
    import torch

    return "cuda" if torch.cuda.is_available() else "cpu"


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    parser.add_argument("--labels", type=Path)
    parser.add_argument("--images", type=Path)
    parser.add_argument("--models", nargs="+", default=["all"], help=f"keys or groups: {', '.join(GROUPS)}")
    parser.add_argument("--out", type=Path, default=Path("out"))
    parser.add_argument("--device", default="auto", choices=["auto", "cuda", "cpu"])
    parser.add_argument("--skip-existing", action="store_true", help="skip models whose raw-<key>.json already exists")
    parser.add_argument("--list", action="store_true", help="list the models and exit")
    args = parser.parse_args(argv)
    logging.basicConfig(level=logging.INFO, format="%(message)s", stream=sys.stderr)

    if args.list:
        for spec in MODELS:
            log.info("%-16s %-11s %s", spec.key, spec.kind, spec.note)
        return 0
    if not args.labels or not args.images:
        parser.error("--labels and --images are required")

    files = label_files(args.labels)
    device = pick_device(args.device)
    log.info("%d images, device %s", len(files), device)
    summaries = []
    for spec in select(args.models):
        target = args.out / f"raw-{spec.key}.json"
        if args.skip_existing and target.exists():
            log.info("· %s: already done", spec.key)
            continue
        log.info("▶ %s (%s)", spec.key, spec.note)
        try:
            cache, summary = run_model(spec, files, args.images, device)
            write_cache(target, cache)
            log.info("  ✓ %.0f ms/image, %d raw detections, loaded in %.0f s", summary["meanMs"], summary["detections"], summary["loadSeconds"])
        except Exception as error:  # one broken model must not stop the others; it is reported
            summary = {"key": spec.key, "ok": False, "error": f"{type(error).__name__}: {error}"[:500]}
            log.error("  ✗ %s", summary["error"])
        summaries.append(summary)
        _free_gpu(device)
    args.out.mkdir(parents=True, exist_ok=True)
    summary_path = args.out / "bench-summary.json"
    merged = merge_summaries(json.loads(summary_path.read_text(encoding="utf-8")) if summary_path.exists() else None, summaries)
    summary_path.write_text(json.dumps({"device": device, "images": len(files), "models": merged}, indent=2), encoding="utf-8")
    failed = [s["key"] for s in summaries if not s["ok"]]
    log.info("done: %d ok, %d failed %s", len(summaries) - len(failed), len(failed), failed or "")
    return 1 if failed and len(failed) == len(summaries) else 0


if __name__ == "__main__":
    raise SystemExit(main())

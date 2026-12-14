"""The raw-output file format shared with the JavaScript side
(src/vision/eval/runEval.js: makeRawCache / readRawCache):
{ "version": 1, "modelId": ..., "rawThreshold": ..., "images": { file: { width, height, raw: [...], ms } } }
Each raw detection: { "label": <class name>, "score": 0-1, "box": { xmin, ymin, xmax, ymax } } in pixels."""
from __future__ import annotations

import json
import math
from pathlib import Path

RAW_CACHE_VERSION = 1


def detection(label: str, score: float, xmin: float, ymin: float, xmax: float, ymax: float) -> dict:
    values = (score, xmin, ymin, xmax, ymax)
    if not all(math.isfinite(float(v)) for v in values):
        raise ValueError(f"non-finite detection for {label}: {values}")
    return {"label": label, "score": round(float(score), 5), "box": {k: round(float(v), 2) for k, v in zip(("xmin", "ymin", "xmax", "ymax"), values[1:])}}


def make_cache(model_id: str, name: str, raw_threshold: float, device: str, entries: dict[str, dict]) -> dict:
    for file, entry in entries.items():
        if not (entry.get("width", 0) > 0 and entry.get("height", 0) > 0 and isinstance(entry.get("raw"), list)):
            raise ValueError(f'entry "{file}" needs width, height and raw[]')
    return {"version": RAW_CACHE_VERSION, "modelId": model_id, "name": name, "rawThreshold": raw_threshold, "device": device, "images": entries}


def write_cache(path: Path, cache: dict) -> None:
    """Write via a temporary file, so a crash never leaves half a file."""
    path.parent.mkdir(parents=True, exist_ok=True)
    tmp = path.with_suffix(".tmp")
    tmp.write_text(json.dumps(cache), encoding="utf-8")
    tmp.replace(path)

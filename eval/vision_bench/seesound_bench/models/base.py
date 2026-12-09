"""What every detector adapter provides. Heavy libraries are imported inside
load(), so the registry and tests work without torch installed."""
from __future__ import annotations

from dataclasses import dataclass
from pathlib import Path
from typing import Callable, Protocol

from PIL import Image

# Same idea as RAW_THRESHOLD in src/vision/models.js: keep weak hits, so the
# JS pipeline's thresholds can be tuned later without re-running the model.
RAW_THRESHOLD = 0.04

# Downloaded weights live outside the (OneDrive-synced) project folder.
WEIGHTS_DIR = Path.home() / ".cache" / "seesound-bench" / "weights"


class Detector(Protocol):
    def load(self, device: str) -> None: ...

    def detect(self, image: Image.Image) -> list[dict]:
        """Raw detections in our class names, pixel boxes (see cache.detection)."""
        ...


@dataclass(frozen=True)
class ModelSpec:
    key: str  # file name part: raw-<key>.json
    model_id: str  # Hugging Face id or weights name
    kind: str  # 'open-vocab' | 'objects365' | 'coco'
    note: str  # shown by --list
    make: Callable[[], Detector]

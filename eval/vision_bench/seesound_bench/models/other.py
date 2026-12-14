"""Detectors outside transformers:
- Ultralytics: YOLO11 / YOLO26 (COCO), YOLO-World v2 and YOLOE (text nouns). AGPL-3.0: fine, non-commercial.
- Roboflow RF-DETR (COCO), via the rfdetr package."""
from __future__ import annotations

import os

from PIL import Image

from ..cache import detection
from ..labels import load_classes
from .base import RAW_THRESHOLD, WEIGHTS_DIR


class UltralyticsDetector:
    """weights: e.g. 'yolo11m.pt', 'yolov8l-worldv2.pt', 'yoloe-11l-seg.pt'. open_vocab: set our nouns as classes."""

    def __init__(self, weights: str, open_vocab: bool) -> None:
        self.weights, self.open_vocab = weights, open_vocab

    def load(self, device: str) -> None:
        WEIGHTS_DIR.mkdir(parents=True, exist_ok=True)
        cwd = os.getcwd()
        os.chdir(WEIGHTS_DIR)  # Ultralytics downloads weights into the current folder
        try:
            if self.weights.startswith("yoloe"):
                from ultralytics import YOLOE

                self.model = YOLOE(self.weights)
                nouns = load_classes().noun_list()
                self.model.set_classes(nouns, self.model.get_text_pe(nouns))
            else:
                from ultralytics import YOLO

                self.model = YOLO(self.weights)
                if self.open_vocab:
                    self.model.set_classes(load_classes().noun_list())
        finally:
            os.chdir(cwd)
        self.device = 0 if device == "cuda" else "cpu"

    def detect(self, image: Image.Image) -> list[dict]:
        classes = load_classes()
        result = self.model.predict(image, conf=RAW_THRESHOLD, device=self.device, verbose=False)[0]
        names = result.names
        out = []
        for box, score, label in zip(result.boxes.xyxy.tolist(), result.boxes.conf.tolist(), result.boxes.cls.tolist()):
            name = names[int(label)]
            cls = classes.from_noun(name) if self.open_vocab else classes.from_vocabulary("coco", name)
            if cls:
                out.append(detection(cls, score, *box))
        return out


class RfDetrDetector:
    """size: 'nano' | 'small' | 'medium' | 'base' | 'large' (COCO-pretrained; people only for us)."""

    def __init__(self, size: str) -> None:
        self.size = size

    def load(self, device: str) -> None:
        import rfdetr
        from rfdetr.utilities.class_names import COCO_CLASSES  # rfdetr >= 1.9

        cls = {"nano": "RFDETRNano", "small": "RFDETRSmall", "medium": "RFDETRMedium", "base": "RFDETRBase", "large": "RFDETRLarge"}[self.size]
        self.model = getattr(rfdetr, cls)(device=device)
        self.names = COCO_CLASSES

    def detect(self, image: Image.Image) -> list[dict]:
        classes = load_classes()
        found = self.model.predict(image, threshold=RAW_THRESHOLD)
        out = []
        for box, score, class_id in zip(found.xyxy.tolist(), found.confidence.tolist(), found.class_id.tolist()):
            cls = classes.from_vocabulary("coco", self.names.get(int(class_id), ""))
            if cls:
                out.append(detection(cls, score, *box))
        return out

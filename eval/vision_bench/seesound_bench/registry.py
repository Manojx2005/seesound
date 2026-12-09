"""Every detector the bench can run. key → raw-<key>.json.
kind: 'open-vocab' (text prompts: people + instruments), 'objects365' (fixed
classes incl. instruments), 'coco' (people only: pair with an instrument model
using `npm run compare:vision -- --combine person+instrument`)."""
from __future__ import annotations

from .models.base import ModelSpec
from .models.hf import FixedClassDetector, GroundingDinoDetector, OwlDetector
from .models.other import RfDetrDetector, UltralyticsDetector


def _owl(key: str, model_id: str, note: str, half: bool = False) -> ModelSpec:
    return ModelSpec(key, model_id, "open-vocab", note, lambda: OwlDetector(model_id, half))


def _gdino(key: str, model_id: str, note: str) -> ModelSpec:
    return ModelSpec(key, model_id, "open-vocab", note, lambda: GroundingDinoDetector(model_id))


def _fixed(key: str, model_id: str, vocabulary: str, note: str) -> ModelSpec:
    return ModelSpec(key, model_id, vocabulary, note, lambda: FixedClassDetector(model_id, vocabulary))


def _ultra(key: str, weights: str, open_vocab: bool, note: str) -> ModelSpec:
    return ModelSpec(key, weights, "open-vocab" if open_vocab else "coco", note, lambda: UltralyticsDetector(weights, open_vocab))


def _rfdetr(size: str, note: str) -> ModelSpec:
    return ModelSpec(f"rfdetr-{size}", f"roboflow/rf-detr-{size}", "coco", note, lambda: RfDetrDetector(size))


MODELS: tuple[ModelSpec, ...] = (
    # Open vocabulary: finds people and instruments from text.
    _owl("owlvit-b32", "google/owlvit-base-patch32", "OWL-ViT B/32: today's lab default"),
    _owl("owlvit-b16", "google/owlvit-base-patch16", "OWL-ViT B/16: finer grid"),
    _owl("owlv2-b16", "google/owlv2-base-patch16-ensemble", "OWLv2 base, 960 px input"),
    _owl("owlv2-l14", "google/owlv2-large-patch14-ensemble", "OWLv2 large (fp16 on GPU)", half=True),
    _gdino("gdino-tiny", "IDEA-Research/grounding-dino-tiny", "Grounding DINO tiny"),
    _gdino("gdino-base", "IDEA-Research/grounding-dino-base", "Grounding DINO base"),
    _gdino("mmgdino-tiny", "openmmlab-community/mm_grounding_dino_tiny_o365v1_goldg_v3det", "MM-Grounding-DINO tiny"),
    _gdino("mmgdino-base", "openmmlab-community/mm_grounding_dino_base_o365v1_goldg_v3det", "MM-Grounding-DINO base"),
    _ultra("yoloworld-s", "yolov8s-worldv2.pt", True, "YOLO-World v2 S: real-time open vocabulary"),
    _ultra("yoloworld-l", "yolov8l-worldv2.pt", True, "YOLO-World v2 L"),
    _ultra("yoloworld-x", "yolov8x-worldv2.pt", True, "YOLO-World v2 X"),
    _ultra("yoloe-11s", "yoloe-11s-seg.pt", True, "YOLOE-11 S: real-time open vocabulary"),
    _ultra("yoloe-11l", "yoloe-11l-seg.pt", True, "YOLOE-11 L"),
    # Objects365: fixed classes that include instruments (Guitar, Drum, Piano, Violin…).
    _fixed("dfine-s-obj365", "ustc-community/dfine-small-obj365", "objects365", "D-FINE S, Objects365"),
    _fixed("dfine-m-obj365", "ustc-community/dfine-medium-obj365", "objects365", "D-FINE M, Objects365"),
    _fixed("dfine-l-obj365", "ustc-community/dfine-large-obj365", "objects365", "D-FINE L, Objects365"),
    _fixed("dfine-x-obj365", "ustc-community/dfine-xlarge-obj365", "objects365", "D-FINE X, Objects365"),
    # COCO: people only.
    _rfdetr("nano", "RF-DETR Nano"),
    _rfdetr("small", "RF-DETR Small"),
    _rfdetr("medium", "RF-DETR Medium"),
    _rfdetr("base", "RF-DETR Base"),
    _fixed("dfine-n-coco", "ustc-community/dfine-nano-coco", "coco", "D-FINE N, COCO"),
    _fixed("dfine-s-coco", "ustc-community/dfine-small-coco", "coco", "D-FINE S, COCO"),
    _fixed("rtdetr-v2-r18", "PekingU/rtdetr_v2_r18vd", "coco", "RT-DETR v2 R18, COCO"),
    _ultra("yolo11n", "yolo11n.pt", False, "YOLO11 n, COCO"),
    _ultra("yolo11m", "yolo11m.pt", False, "YOLO11 m, COCO"),
    _ultra("yolo26n", "yolo26n.pt", False, "YOLO26 n, COCO"),
    _ultra("yolo26m", "yolo26m.pt", False, "YOLO26 m, COCO"),
)

BY_KEY = {spec.key: spec for spec in MODELS}
GROUPS = {"all": [s.key for s in MODELS], **{kind: [s.key for s in MODELS if s.kind == kind] for kind in ("open-vocab", "objects365", "coco")}}


def select(names: list[str]) -> list[ModelSpec]:
    """Model keys and/or group names (all, open-vocab, objects365, coco), in order, without repeats."""
    keys: list[str] = []
    for name in names:
        expanded = GROUPS.get(name, [name])
        for key in expanded:
            if key not in BY_KEY:
                raise ValueError(f'unknown model "{key}" (see --list)')
            if key not in keys:
                keys.append(key)
    return [BY_KEY[k] for k in keys]

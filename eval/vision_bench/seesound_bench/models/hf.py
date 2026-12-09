"""Hugging Face transformers detectors:
- OWL-ViT / OWLv2 (text prompts)
- Grounding DINO / MM-Grounding-DINO (text nouns)
- fixed-class detectors: D-FINE, RT-DETR (COCO or Objects365 labels)"""
from __future__ import annotations

from PIL import Image

from ..cache import detection
from ..labels import load_classes
from .base import RAW_THRESHOLD


def _size(image: Image.Image) -> list[tuple[int, int]]:
    return [(image.height, image.width)]


class OwlDetector:
    """OWL-ViT and OWLv2: one CLIP-style text query per prompt."""

    def __init__(self, model_id: str, half: bool = False) -> None:
        self.model_id, self.half = model_id, half
        self.prompts = load_classes().prompt_list()

    def load(self, device: str) -> None:
        import torch
        from transformers import AutoModelForZeroShotObjectDetection, AutoProcessor

        self.torch, self.device = torch, device
        self.processor = AutoProcessor.from_pretrained(self.model_id)
        dtype = torch.float16 if self.half and device == "cuda" else torch.float32
        self.model = AutoModelForZeroShotObjectDetection.from_pretrained(self.model_id, torch_dtype=dtype).to(device).eval()
        self.dtype = dtype

    def detect(self, image: Image.Image) -> list[dict]:
        classes = load_classes()
        inputs = self.processor(text=[self.prompts], images=image, return_tensors="pt").to(self.device)
        inputs["pixel_values"] = inputs["pixel_values"].to(self.dtype)
        with self.torch.inference_mode():
            outputs = self.model(**inputs)
        result = self.processor.post_process_grounded_object_detection(outputs, threshold=RAW_THRESHOLD, target_sizes=_size(image), text_labels=[self.prompts])[0]
        return [
            detection(classes.prompts[self.prompts[int(label)]], score, *box)
            for score, label, box in zip(result["scores"].tolist(), result["labels"].tolist(), result["boxes"].tolist())
        ]


class GroundingDinoDetector:
    """Grounding DINO family: nouns joined into one caption; phrases mapped back to classes."""

    def __init__(self, model_id: str) -> None:
        self.model_id = model_id
        self.nouns = load_classes().noun_list()

    def load(self, device: str) -> None:
        import torch
        from transformers import AutoModelForZeroShotObjectDetection, AutoProcessor

        self.torch, self.device = torch, device
        self.processor = AutoProcessor.from_pretrained(self.model_id)
        self.model = AutoModelForZeroShotObjectDetection.from_pretrained(self.model_id).to(device).eval()

    def detect(self, image: Image.Image) -> list[dict]:
        classes = load_classes()
        inputs = self.processor(images=image, text=[self.nouns], return_tensors="pt").to(self.device)
        with self.torch.inference_mode():
            outputs = self.model(**inputs)
        result = self.processor.post_process_grounded_object_detection(
            outputs, inputs.input_ids, threshold=RAW_THRESHOLD, text_threshold=RAW_THRESHOLD, target_sizes=_size(image)
        )[0]
        texts = result.get("text_labels", result.get("labels"))
        out = []
        for score, text, box in zip(result["scores"].tolist(), texts, result["boxes"].tolist()):
            cls = classes.from_noun(str(text))
            if cls:
                out.append(detection(cls, score, *box))
        return out


class FixedClassDetector:
    """D-FINE, RT-DETR…: the model's own labels, mapped through a vocabulary in classes.json."""

    def __init__(self, model_id: str, vocabulary: str) -> None:
        self.model_id, self.vocabulary = model_id, vocabulary

    def load(self, device: str) -> None:
        import torch
        from transformers import AutoImageProcessor, AutoModelForObjectDetection

        self.torch, self.device = torch, device
        self.processor = AutoImageProcessor.from_pretrained(self.model_id)
        self.model = AutoModelForObjectDetection.from_pretrained(self.model_id).to(device).eval()
        self.id2label = self.model.config.id2label

    def detect(self, image: Image.Image) -> list[dict]:
        classes = load_classes()
        inputs = self.processor(images=image, return_tensors="pt").to(self.device)
        with self.torch.inference_mode():
            outputs = self.model(**inputs)
        result = self.processor.post_process_object_detection(outputs, threshold=RAW_THRESHOLD, target_sizes=_size(image))[0]
        out = []
        for score, label, box in zip(result["scores"].tolist(), result["labels"].tolist(), result["boxes"].tolist()):
            cls = classes.from_vocabulary(self.vocabulary, self.id2label[int(label)])
            if cls:
                out.append(detection(cls, score, *box))
        return out

"""Classes, prompts and model vocabularies, read from src/vision/classes.json
(the same file the JavaScript uses), so both sides always agree."""
from __future__ import annotations

import json
from dataclasses import dataclass
from functools import lru_cache
from pathlib import Path

CLASSES_JSON = Path(__file__).resolve().parents[3] / "src" / "vision" / "classes.json"


@dataclass(frozen=True)
class Classes:
    person: str
    instruments: tuple[str, ...]
    prompts: dict[str, str]  # prompt -> class name
    vocabularies: dict[str, dict[str, str]]  # vocabulary -> {model label -> class name}

    @property
    def names(self) -> tuple[str, ...]:
        return (self.person, *self.instruments)

    def prompt_list(self) -> list[str]:
        """Prompts for CLIP-style open-vocabulary models (OWL-ViT, OWLv2)."""
        return list(self.prompts)

    def noun_list(self) -> list[str]:
        """Plain lower-case class names, for grounding models (Grounding DINO, YOLO-World, YOLOE)."""
        return [name.lower() for name in self.names]

    def from_noun(self, text: str) -> str | None:
        """Map a grounding model's returned phrase back to a class (exact, then longest contained name)."""
        text = text.strip().lower()
        by_noun = {name.lower(): name for name in self.names}
        if text in by_noun:
            return by_noun[text]
        hits = [noun for noun in by_noun if noun in text]
        return by_noun[max(hits, key=len)] if hits else None

    def from_vocabulary(self, vocabulary: str, label: str) -> str | None:
        return self.vocabularies.get(vocabulary, {}).get(label)


def parse_classes(data: dict) -> Classes:
    instruments = tuple(item["name"] for item in data["instruments"])
    prompts = {p: data["person"]["name"] for p in data["person"]["prompts"]}
    for item in data["instruments"]:
        prompts.update({p: item["name"] for p in item["prompts"]})
    return Classes(data["person"]["name"], instruments, prompts, data["vocabularies"])


@lru_cache(maxsize=1)
def load_classes(path: Path = CLASSES_JSON) -> Classes:
    return parse_classes(json.loads(path.read_text(encoding="utf-8")))

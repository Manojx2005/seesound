"""Reads the symbols a score reader must tell apart out of SMuFL music fonts, as outlines in staff spaces.

    python scripts/score-shapes/extract.py <folder with .otf/.ttf fonts> outlines.json
    node scripts/score-shapes/build.mjs outlines.json
"""
import json
import sys
from pathlib import Path

from fontTools.pens.basePen import BasePen
from fontTools.ttLib import TTFont

NAMED = {
    0xE0A2: "whole", 0xE0A3: "half", 0xE0A4: "black",
    0xE260: "flat", 0xE261: "natural", 0xE262: "sharp", 0xE263: "doubleSharp", 0xE264: "doubleFlat",
    0xE050: "clefG", 0xE052: "clefG8down", 0xE053: "clefG8up", 0xE05C: "clefC", 0xE062: "clefF", 0xE064: "clefF8down", 0xE065: "clefF8up",
}
# Symbols that must not be taken for one of those: rests, flags, dots, time signatures, percussion, articulations, dynamics, ornaments.
OTHER = [0xE0A0, 0xE0A9, 0xE069, 0xE1E7, 0xE4C0, 0xE4C1, 0xE4CE, 0xE566, 0xE567, 0xE56C, 0xE56D, 0xE650, 0xE655, 0xE045, 0xE047, 0xE048, 0xE610, 0xE612,
         *range(0xE4E2, 0xE4EA), *range(0xE240, 0xE248), *range(0xE080, 0xE08C), *range(0xE4A0, 0xE4AE), *range(0xE520, 0xE526)]


class OutlinePen(BasePen):
    """Collects 0 move, 1 line, 2 curve, 4 close, as pdf.js does."""

    def __init__(self, glyphs, scale):
        super().__init__(glyphs)
        self.scale, self.out = scale, []

    def _put(self, op, *points):
        self.out.append(op)
        for x, y in points:
            self.out += [round(x * self.scale, 4), round(y * self.scale, 4)]

    def _moveTo(self, point): self._put(0, point)
    def _lineTo(self, point): self._put(1, point)
    def _curveToOne(self, a, b, c): self._put(2, a, b, c)
    def _closePath(self): self.out.append(4)


def main(folder, target):
    symbols = []
    for path in sorted(Path(folder).glob("*.[ot]tf")):
        font = TTFont(path)
        glyphs, codes = font.getGlyphSet(), font.getBestCmap()
        scale = 4 / font["head"].unitsPerEm  # SMuFL: the staff is one em high
        for code in [*NAMED, *OTHER]:
            if code not in codes:
                continue
            pen = OutlinePen(glyphs, scale)
            glyphs[codes[code]].draw(pen)
            if pen.out:
                symbols.append({"font": path.stem, "name": NAMED.get(code, "other"), "code": f"{code:X}", "path": pen.out})
    Path(target).write_text(json.dumps(symbols))
    print(len(symbols), "symbols")


main(*sys.argv[1:3])

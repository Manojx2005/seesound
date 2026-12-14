// The pinned Isophonics release has gaps in its file numbering.
export const partitions = {
  'rwc-pop': [[0, 99]],
  isophonics: [[0, 197], [236, 236], [238, 238], [240, 243], [245, 252],
    [256, 256], [258, 258], [260, 260], [264, 266], [286, 292]],
  uspop2002: [[0, 194]],
  'robbie-williams': [[0, 61]],
};

export function filenames(source) {
  return partitions[source].flatMap(([first, last]) =>
    Array.from({ length: last - first + 1 }, (_, index) => `${source}_${first + index}.jams`));
}

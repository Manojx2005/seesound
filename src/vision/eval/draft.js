// Labelling help: turn the pipeline's answers into a labels file to correct by
// hand, which is much faster than drawing every box from scratch.
// Also matches label paths to the files picked in the browser.
import { ANNOTATION_VERSION } from './annotations.js';

const round = (box) => box.map((v) => Math.round(v * 10000) / 10000);

/** @param {{ file: string, stages: { performers: object[], unassigned: object[] } }[]} results */
export function toAnnotationDraft(results) {
  return {
    version: ANNOTATION_VERSION,
    images: results.map(({ file, stages }) => ({
      file,
      performers: stages.performers.map((p) => ({
        box: round(p.person.box),
        instrument: p.instrument ? p.instrument.cls : null,
        ...(p.instrument ? { instrumentBox: round(p.instrument.box) } : {}),
        position: p.position,
      })),
      looseInstruments: stages.unassigned.map((d) => ({ instrument: d.cls, box: round(d.box) })),
      audience: stages.audience.map((a) => round(a.person.box)),
    })),
  };
}

const normalizePath = (path) => path.replace(/\\/g, '/').replace(/^\.\//, '');
const basename = (path) => normalizePath(path).split('/').pop();

/**
 * Find the picked file a label's "file" refers to: same path, the picked path
 * ending with it (a parent folder was picked), or else the same file name if
 * that name is unique.
 * @param {string} labelFile
 * @param {string[]} pickedPaths
 * @returns {string | null}
 */
export function findPickedFile(labelFile, pickedPaths) {
  const want = normalizePath(labelFile);
  const paths = pickedPaths.map(normalizePath);
  const exact = paths.indexOf(want);
  if (exact >= 0) return pickedPaths[exact];
  const unique = (test) => {
    const hits = paths.map((p, i) => [p, i]).filter(([p]) => test(p));
    return hits.length === 1 ? pickedPaths[hits[0][1]] : null;
  };
  // Ambiguous matches (two picked files fit) give null rather than a guess.
  const bySuffix = paths.filter((p) => p.endsWith(`/${want}`)).length;
  if (bySuffix > 0) return unique((p) => p.endsWith(`/${want}`));
  return unique((p) => basename(p) === basename(want));
}

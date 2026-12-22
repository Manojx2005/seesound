// The flowers the listener chose to keep: a few numbers and a name each, in this browser only.
const STORE = 'seesound.garden';
export const MAX_FLOWERS = 300;

const isNote = (pc) => Number.isInteger(pc) && pc >= 0 && pc < 12;
const isFlower = (f) => typeof f?.id === 'string' && Number.isFinite(f.addedAt) && isNote(f.heart) && isNote(f.edge)
  && f.petals >= 3 && f.petals <= 12 && f.point >= 0 && f.point <= 1 && Number.isFinite(f.seed);

export function readGarden() {
  try {
    const saved = JSON.parse(localStorage.getItem(STORE) ?? '[]');
    return Array.isArray(saved) ? saved.filter(isFlower) : [];
  } catch {
    return []; // no storage, or not ours
  }
}

/** Keeps the list; false when the browser would not. */
function writeGarden(flowers) {
  try {
    localStorage.setItem(STORE, JSON.stringify(flowers));
    return true;
  } catch {
    return false;
  }
}

/** Adds a flower, newest first (the same song again replaces its own). Returns the garden, or null when it could not be saved. */
export function plant(flower) {
  const next = [flower, ...readGarden().filter(({ id }) => id !== flower.id)].slice(0, MAX_FLOWERS);
  return writeGarden(next) ? next : null;
}

export function uproot(id) {
  const next = readGarden().filter((flower) => flower.id !== id);
  writeGarden(next);
  return next;
}

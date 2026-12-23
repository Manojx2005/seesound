// Gathers notes into steps: everything that starts together. A tied note goes on sounding, so it is no step of its own.
export function gatherSteps() {
  const steps = new Map();
  const ties = new Map();
  return {
    /** tie: { isEnd, isStart } */
    add(note, beat, { isEnd, isStart }, measure) {
      const key = note.staff + ':' + note.midi;
      const held = isEnd ? ties.get(key) : null;
      if (held) held.beats += note.beats;
      else {
        const id = Math.round(beat * 960);
        const step = steps.get(id) ?? { beat, measure, notes: [] };
        if (!step.notes.some(({ midi }) => midi === note.midi)) step.notes.push(note);
        steps.set(id, step);
      }
      if (isStart) ties.set(key, held ?? note);
      else ties.delete(key);
    },
    all: () => [...steps.values()].sort((a, b) => a.beat - b.beat),
  };
}

import { midiHz } from './synthetic.js';

export function makePhrase(notes, duration, rate, detune = 0) {
  const signal = new Float32Array(Math.round(duration * rate));
  for (const { midi, t0, t1, strength = .22, partials = [1, .20, .09, .04] } of notes) {
    const hz = midiHz(midi) * 2 ** (detune / 1200);
    const start = Math.round(t0 * rate / 1000);
    const end = Math.min(signal.length, Math.round(t1 * rate / 1000));
    for (let i = start; i < end; i += 1) {
      const time = (i - start) / rate;
      const gain = Math.min(1, time / .008, (end - i) / rate / .018) * strength;
      for (let h = 0; h < partials.length; h += 1) signal[i] += gain * partials[h] * Math.sin(2 * Math.PI * hz * (h + 1) * time);
    }
  }
  return signal;
}

function matchNotes(found, expected, includeOffsets) {
  const matching = new Map();
  const pitches = new Map();
  expected.forEach((note, index) => {
    if (!pitches.has(note.midi)) pitches.set(note.midi, []);
    pitches.get(note.midi).push(index);
  });
  const edges = found.map((a) => {
    const pitch = a.midi + (a.cents ?? 0) / 100;
    const matches = [];
    for (let midi = Math.ceil(pitch - .5); midi <= Math.floor(pitch + .5); midi += 1) {
      for (const index of pitches.get(midi) ?? []) {
        const b = expected[index];
        if (Math.abs(a.t0 - b.t0) <= 50
          && (!includeOffsets || a.t1 !== null && Math.abs(a.t1 - b.t1) <= Math.max(50, .2 * (b.t1 - b.t0)))) {
          matches.push(index);
        }
      }
    }
    return matches;
  });
  function assign(index, visited) {
    for (const target of edges[index]) {
      if (visited.has(target)) continue;
      visited.add(target);
      if (!matching.has(target) || assign(matching.get(target), visited)) {
        matching.set(target, index);
        return true;
      }
    }
    return false;
  }
  found.forEach((_, index) => assign(index, new Set()));
  return Array.from(matching, ([target, index]) => [found[index], expected[target]]);
}

export function noteScores(found, expected, includeOffsets = false) {
  const matches = matchNotes(found, expected, includeOffsets);
  const truePositives = matches.length;
  const precision = found.length ? truePositives / found.length : Number(expected.length === 0);
  const recall = expected.length ? truePositives / expected.length : 1;
  const named = matches.filter(([, reference]) => reference.letter);
  const nameAccuracy = named.length ? named.filter(([prediction, reference]) => prediction.name?.letter === reference.letter).length / named.length : null;
  return { truePositives, predicted: found.length, expected: expected.length, precision, recall,
    f1: precision + recall ? 2 * precision * recall / (precision + recall) : 0, nameAccuracy };
}

const event = (midi, t0, t1, letter) => ({ midi, t0, t1, letter });
export function noteCases() {
  return [
    { id: 'a4', notes: [event(69, 260, 1120, 'A4')], seconds: 1.6 },
    { id: 'c-major', key: { tonic: 0, mode: 'major', confidence: .3, label: 'C major' },
      notes: [event(60, 290, 1350, 'C4'), event(64, 290, 1350, 'E4'), event(67, 290, 1350, 'G4')], seconds: 1.75 },
    { id: 'd-arpeggio', key: { tonic: 2, mode: 'major', confidence: .3 },
      notes: [event(62, 200, 480, 'D4'), event(66, 480, 740, 'F♯4'), event(69, 740, 1000, 'A4'), event(74, 1000, 1290, 'D5')], seconds: 1.8 },
    { id: 'sustained', notes: [event(57, 380, 3300, 'A3')], seconds: 3.8 },
    { id: 'repeated', notes: [event(72, 250, 620, 'C5'), event(72, 730, 1070, 'C5'), event(72, 1180, 1520, 'C5')], seconds: 2 },
    { id: 'detuned', cents: -31.8, notes: [event(69, 350, 1500, 'A4')], seconds: 1.8 },
    { id: 'enharmonic', key: { tonic: 1, mode: 'major', confidence: .3, label: 'D♭ major' },
      notes: [event(61, 340, 810, 'D♭4'), event(65, 950, 1380, 'F4'), event(68, 1450, 1850, 'A♭4')], seconds: 2.15 },
    { id: 'silence', notes: [], seconds: 1.4 },
  ];
}

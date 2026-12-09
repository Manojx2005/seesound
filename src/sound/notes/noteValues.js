import { spellingConfidence } from './spelling.js';

const reading = (raw, conf) => ({ raw, conf });

export function noteReadings(notes, key, fallbackHeight) {
  const active = notes.filter(({ t1 }) => t1 === null);
  const confidence = active.reduce((sum, event) => sum + event.conf, 0) / (active.length || 1);
  const strengths = active.map(({ velocity }) => Math.max(.05, velocity) ** 2);
  const loudness = strengths.reduce((sum, weight) => sum + weight, 0);
  const height = active.reduce((sum, note, index) => sum + (note.midi + note.cents / 100) * strengths[index], 0);
  const names = active.length ? { label: active.map(({ name }) => name.letter + ' / ' + name.fixedDo).join(' · '),
    names: active.map(({ name }) => name) } : null;
  const eventConfidence = notes.reduce((sum, note) => sum + note.conf, 0) / (notes.length || 1);
  return {
    'notes.events': reading(notes, eventConfidence),
    'notes.name': reading(names, names ? confidence * spellingConfidence(key) : 0),
    'pitch.height': loudness > 0 ? reading(height / loudness, confidence) : fallbackHeight,
  };
}

export function spectralPitchHeight(frame, tuning) {
  if (Math.max(...frame.chroma) < .25) return reading(null, 0);
  const peaks = frame.peaks.filter(({ hz }) => hz >= 60 && hz <= 2000);
  const max = Math.max(0, ...peaks.map(({ amplitude }) => amplitude));
  const salient = peaks.filter(({ amplitude }) => amplitude >= max * .15);
  const [weighted, total] = salient.reduce(([sum, power], { hz, amplitude }) => {
    const weight = amplitude ** 2;
    return [sum + weight * (69 + 12 * Math.log2(hz / 440) - tuning / 100), power + weight];
  }, [0, 0]);
  return total > 0 ? reading(weighted / total, .35) : reading(null, 0);
}

import { PARAMETERS, parameterById } from './registry.js';

const clamp = (x) => Math.max(0, Math.min(1, x));

export function normalise(description, raw) {
  if (raw === null || !description.range) return null;
  const [min, max] = description.range;
  const scalar = Array.isArray(raw)
    ? Math.max(...raw)
    : typeof raw === 'object'
      ? raw.hnr ?? raw.count ?? raw.rise ?? raw.bpm ?? raw.rate ?? raw.logAttack ?? raw.lra
      : raw;
  if (!Number.isFinite(scalar)) return null;
  return description.scale === 'log'
    ? clamp(Math.log(Math.max(min, scalar) / min) / Math.log(max / min))
    : clamp((scalar - min) / (max - min));
}

export function toLensFrame(t, values = {}, events = []) {
  return {
    t,
    params: Object.fromEntries(PARAMETERS.map((p) => {
      const { raw = null, conf = raw === null ? 0 : 1 } = values[p.id] ?? {};
      return [p.id, { raw, value: normalise(p, raw), conf: clamp(conf) }];
    })),
    notes: [...events],
  };
}

const fraction = (x) => Number.isFinite(x) && x >= 0 && x <= 1;
function isJson(value) {
  if (value === null || typeof value === 'boolean' || typeof value === 'string') return true;
  if (typeof value === 'number') return Number.isFinite(value);
  if (Array.isArray(value)) return value.every(isJson);
  return typeof value === 'object' && Object.getPrototypeOf(value) === Object.prototype && Object.values(value).every(isJson);
}

function validRaw(description, raw) {
  if (raw === null) return true;
  if (description.kind === 'vector') {
    const expected = description.vectorLength ?? 12;
    const isUnit = description.range?.[0] === 0 && description.range?.[1] === 1;
    return Array.isArray(raw) && raw.length === expected && raw.every(isUnit ? fraction : Number.isFinite);
  }
  if (description.kind === 'category') return typeof raw === 'object' && !Array.isArray(raw) && isJson(raw);
  if (description.kind === 'events') return Array.isArray(raw) && raw.every(validNote);
  return isJson(raw) && normalise(description, raw) !== null;
}

function validNote(note) {
  return typeof note?.id === 'string' && Number.isFinite(note.t0) && note.t0 >= 0
    && (note.t1 === null || Number.isFinite(note.t1) && note.t1 >= note.t0)
    && Number.isInteger(note.midi) && note.midi >= 0 && note.midi <= 127
    && Number.isFinite(note.cents) && note.pitchClass === note.midi % 12 && Number.isInteger(note.octave)
    && typeof note.name?.letter === 'string' && typeof note.name.fixedDo === 'string'
    && fraction(note.conf) && fraction(note.velocity) && isJson(note);
}

export function isLensFrame(frame) {
  if (!Number.isFinite(frame?.t) || frame.t < 0 || !Array.isArray(frame.notes) || !frame.params) return false;
  const entries = Object.entries(frame.params);
  return frame.notes.every(validNote) && entries.length === PARAMETERS.length
    && entries.every(([id, sample]) => parameterById(id) && sample && validRaw(parameterById(id), sample.raw)
      && (sample.value === null || fraction(sample.value)) && fraction(sample.conf));
}

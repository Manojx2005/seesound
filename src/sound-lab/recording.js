import { dateStamp } from '../sound/review.js';

export function createFrameRecorder() {
  const frames = [];
  let lastGeneration;
  return {
    push(entry) {
      if (!entry?.frame) return;
      const { clip, elapsed, frame: { t, params, notes }, generation } = entry;
      if (!Number.isFinite(elapsed) || !Number.isFinite(t) || !params || !Array.isArray(notes)) return;
      const snapshot = { clip, elapsed, frame: { t, params, notes } };
      if (lastGeneration === generation && frames.at(-1)?.frame.t === t) frames[frames.length - 1] = snapshot;
      else frames.push(snapshot);
      lastGeneration = generation;
    },
    count: () => frames.length,
    snapshot: (date) => ({ version: 1, app: 'seesound', type: 'lens-frames', date: dateStamp(date), frames: [...frames] }),
  };
}

function csvCell(value) {
  if (value === null || value === undefined) return '';
  if (typeof value === 'number') return String(value);
  return '"' + String(value).replaceAll('"', '""') + '"';
}

export const sessionJson = (session) => JSON.stringify(session) + '\n';

export function sessionCsv(session) {
  const rows = session.frames.flatMap(({ clip, elapsed, frame }) =>
    Object.entries(frame.params).map(([id, { raw, value, conf }]) =>
      [clip, elapsed, id, raw === null ? null : typeof raw === 'number' ? raw : JSON.stringify(raw), value, conf].map(csvCell).join(',')));
  return ['clip,t,param,raw,value,confidence', ...rows].join('\r\n') + '\r\n';
}

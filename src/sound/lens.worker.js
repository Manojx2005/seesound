import { createHarmonyTracker } from '../harmony/tracker.js';
import { createLensEngine } from './lensEngine.js';
import { createNoteWorkerClient } from './notes/noteWorkerClient.js';

const PUBLISH_MS = 1000 / 15;

export function createLensReceiver(post, noteClient = null) {
  let engine;
  let tracker;
  let generation;
  let publishedAt = -Infinity;
  let stream;
  let lastChunk;
  let noteSource;
  let noteHistory;
  let clippedAt;

  function publish(t = lastChunk?.t) {
    if (!lastChunk) return;
    publishedAt = t;
    post({ generation, clip: lastChunk.clip, elapsed: lastChunk.elapsed, noteSource, noteHistory,
      clipped: t - clippedAt <= 1500, frame: engine.frame(t) });
  }

  return (data) => {
    if (data.type === 'reset') {
      generation = data.generation;
      engine = createLensEngine({ sampleRate: data.sampleRate });
      tracker = data.trackHere ? createHarmonyTracker({ sampleRate: data.sampleRate }) : null;
      publishedAt = -Infinity;
      lastChunk = null;
      noteSource = null;
      noteHistory = [];
      clippedAt = -Infinity;
      stream = noteClient?.reset(data.sampleRate, (notes, source, finished) => {
        if (generation !== data.generation) return;
        noteSource = source;
        noteHistory = notes;
        engine.receiveNotes(notes, undefined, source);
        if (lastChunk?.ended && finished) publish();
      });
    } else if (data.type === 'chunk' && engine && generation === data.generation) {
      if (data.model !== undefined) engine.receiveModel(data.model);
      const events = tracker ? tracker.push(data.samples) : data.events;
      engine.push(data.samples, { events, captureTime: data.t, stereo: data.quality?.stereo ?? null, collect: false });
      if (data.quality?.clipped) clippedAt = data.t;
      // Keep event time on the capture clock even if inference finishes late.
      lastChunk = { t: data.t, clip: data.clip, elapsed: data.elapsed };
      stream?.push(data.samples, data.t, engine.noteContext());
      if (data.t - publishedAt >= PUBLISH_MS) publish();
    } else if (data.type === 'finish' && generation === data.generation && lastChunk && !lastChunk.ended) {
      lastChunk = { ...lastChunk, ended: true };
      stream?.finish();
    }
  };
}

if (typeof WorkerGlobalScope !== 'undefined' && self instanceof WorkerGlobalScope) {
  const notes = createNoteWorkerClient(() => new Worker(new URL('./notes/notes.worker.js', import.meta.url), { type: 'module' }));
  const receive = createLensReceiver((message) => self.postMessage(message), notes);
  self.onmessage = ({ data }) => receive(data);
}

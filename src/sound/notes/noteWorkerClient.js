import { fallbackActivations } from './fallback.js';
import { createNoteStream } from './noteStream.js';
import { createNoteTracker } from './noteTracker.js';

const MAX_WINDOW_CPU_MS = 250;

export function createNoteWorkerClient(makeWorker) {
  let port = null;
  let current = null;
  let pending = null;
  let serial = 0;
  let tried = false;

  function publish(owner, finished) {
    const notes = owner.tracker.snapshot(owner.stream.time(), 10000);
    const reported = owner.source === 'spectral' ? notes.map((event) => ({ ...event, conf: .6 * event.conf })) : notes;
    owner.onResult(reported, owner.source, finished);
  }

  function receive(result) {
    if (!pending || result.id !== pending.id) return;
    const { owner, window } = pending;
    pending = null;
    if (owner === current) {
      owner.tracker.consume(result.frames, owner.key);
      if (window.final) {
        owner.tracker.finish(window.commitEnd);
        owner.finished = true;
      }
      owner.source = result.source;
      // A cold or preempted inference can be slow once. Change cadence only under sustained load.
      owner.slowCount = result.inferenceMs > MAX_WINDOW_CPU_MS ? owner.slowCount + 1 : 0;
      if (owner.slowCount >= 2) owner.slow = true;
      publish(owner, owner.finished);
    }
    pump();
  }

  function disconnect() {
    port?.terminate();
    port = null;
    if (pending) {
      const { id, window, tuning } = pending;
      receive({ id, source: 'spectral', frames: pending.owner === current ? fallbackActivations(window, tuning) : [] });
    }
  }

  function warm() {
    if (tried) return;
    tried = true;
    try {
      port = makeWorker();
      port.onmessage = ({ data }) => receive(data);
      port.onerror = disconnect;
      port.postMessage({ type: 'warm' });
    } catch {
      disconnect();
    }
  }

  function pump() {
    if (!current || pending) return;
    const owner = current;
    const window = owner.stream.take(owner.slow);
    if (!window) {
      if (owner.ending && !owner.finished) {
        owner.finished = true;
        const t = owner.stream.time();
        owner.tracker.finish(t);
        publish(owner, true);
      }
      return;
    }
    const job = { type: 'analyse', id: ++serial, window, tuning: owner.tuning };
    pending = { ...job, owner };
    // Retain the original window until a valid response so a crashed worker can recover locally.
    if (port) port.postMessage(job);
    else receive({ id: job.id, source: 'spectral', frames: fallbackActivations(window, job.tuning) });
  }

  function reset(rate, onResult) {
    const owner = { stream: createNoteStream(rate), tracker: createNoteTracker(), onResult, key: null, tuning: 0,
      source: null, slow: false, slowCount: 0, ending: false, finished: false };
    current = owner;
    warm();
    return {
      push(chunk, t, { key, tuning }) {
        owner.key = key;
        owner.tuning = tuning;
        owner.stream.push(chunk, t);
        pump();
      },
      finish() {
        owner.ending = true;
        owner.stream.finish();
        pump();
      },
    };
  }

  return { reset };
}

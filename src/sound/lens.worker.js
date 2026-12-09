import { createHarmonyTracker } from '../harmony/tracker.js';
import { createLensEngine } from './lensEngine.js';

const PUBLISH_MS = 1000 / 15;

export function createLensReceiver(post) {
  let engine;
  let tracker;
  let generation;
  let publishedAt = -Infinity;
  return (data) => {
    if (data.type === 'reset') {
      generation = data.generation;
      engine = createLensEngine({ sampleRate: data.sampleRate });
      tracker = data.trackHere ? createHarmonyTracker({ sampleRate: data.sampleRate }) : null;
      publishedAt = -Infinity;
    } else if (data.type === 'chunk' && engine && generation === data.generation) {
      if (data.model !== undefined) engine.receiveModel(data.model);
      const events = tracker ? tracker.push(data.samples) : data.events;
      engine.push(data.samples, { events, collect: false });
      if (data.t - publishedAt >= PUBLISH_MS) {
        publishedAt = data.t;
        post({ generation, clip: data.clip, elapsed: data.elapsed, frame: engine.frame(data.t) });
      }
    }
  };
}

if (typeof WorkerGlobalScope !== 'undefined' && self instanceof WorkerGlobalScope) {
  const receive = createLensReceiver((message) => self.postMessage(message));
  self.onmessage = ({ data }) => receive(data);
}

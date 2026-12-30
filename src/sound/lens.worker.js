// The sound lens beside the page. It starts empty: the lens and its chord model (about 280 kB compressed) are fetched at the first
// message ({ type: 'warm' } does nothing else), and what comes meanwhile waits its turn.
import { createNoteWorkerClient } from './notes/noteWorkerClient.js';

const makeNotes = () => createNoteWorkerClient(() => new Worker(new URL('./notes/notes.worker.js', import.meta.url), { type: 'module' }));

/** Hands messages in order to the receiver that load() resolves to. After a failed load the next message tries again. */
export function createLateReceiver(load) {
  let receive = null;
  let loading = null;
  let waiting = [];
  return (data) => {
    if (receive) { receive(data); return; }
    waiting.push(data);
    loading ??= load().then((ready) => {
      receive = ready;
      waiting.forEach((message) => receive(message));
      waiting = [];
    }, () => {
      loading = null;
      waiting = waiting.filter(({ type }) => type === 'reset').slice(-1); // which sound it is; without it the next try would stay silent
    });
  };
}

if (typeof WorkerGlobalScope !== 'undefined' && self instanceof WorkerGlobalScope) {
  const receive = createLateReceiver(() => import('./lensReceiver.js').then(({ createLensReceiver }) => createLensReceiver((message) => self.postMessage(message), makeNotes())));
  self.onmessage = ({ data }) => receive(data);
}

// Web Worker: fingerprints library songs, keeps the lookup index in memory,
// and matches live audio against it. Everything stays on this device.
import { buildIndex, fingerprint, matchQuery } from '../library/landmark.js';
import { createLibraryStore } from '../library/store.js';

const store = createLibraryStore();
let songs = []; // full records (with fingerprints)
let index = new Map();

const summary = () => songs.map(({ id, title, artist, durationS, addedAt }) => ({ id, title, artist, durationS, addedAt }));
const publish = () => self.postMessage({ type: 'songs', songs: summary() });
const rebuild = () => { index = buildIndex(songs); };

async function init() {
  try {
    songs = (await store.all()).sort((a, b) => a.addedAt - b.addedAt);
    rebuild();
    publish();
  } catch (error) {
    self.postMessage({ type: 'error', message: `Couldn’t open the song library: ${error.message}` });
  }
}

async function add({ id, title, artist, samples, sampleRate }) {
  try {
    const { times, hashes } = fingerprint(samples);
    if (hashes.length === 0) throw new Error('no fingerprints (is the file silent?)');
    const song = { id, title, artist, durationS: samples.length / sampleRate, addedAt: Date.now(), times, hashes };
    await store.put(song);
    songs = [...songs.filter((s) => s.id !== id), song];
    rebuild();
    publish();
    self.postMessage({ type: 'added', id });
  } catch (error) {
    self.postMessage({ type: 'add-error', id, message: `Couldn’t add “${title}”: ${error.message}` });
  }
}

async function remove({ id }) {
  try {
    await store.remove(id);
    songs = songs.filter((s) => s.id !== id);
    rebuild();
    publish();
  } catch (error) {
    self.postMessage({ type: 'error', message: `Couldn’t remove the song: ${error.message}` });
  }
}

function match({ requestId, samples }) {
  const result = matchQuery(index, fingerprint(samples), songs.length);
  const song = result ? songs[result.songIndex] : null;
  self.postMessage({
    type: 'match',
    requestId,
    result: song ? { id: song.id, title: song.title, artist: song.artist, durationS: song.durationS, position: result.position, aligned: result.aligned } : null,
  });
}

self.onmessage = ({ data }) => {
  if (data.type === 'init') init();
  else if (data.type === 'add') add(data);
  else if (data.type === 'remove') remove(data);
  else if (data.type === 'match') match(data);
};

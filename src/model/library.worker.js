// Web Worker: fingerprints library songs, keeps the lookup index in memory,
// and matches live audio against it. Everything stays on this device.
import { buildIndex, fingerprint, matchQuery } from '../library/landmark.js';
import { createLibraryStore } from '../library/store.js';
import { loudnessCurve } from '../poster/posterSong.js';

const store = createLibraryStore();
let songs = []; // full records (with fingerprints)
let index = new Map();

const summary = () => songs.map(({ id, title, artist, durationS, addedAt, chart, loudness }) => ({
  id, title, artist, durationS, addedAt, chordCount: chart?.segments.length, chartFailed: chart === null,
  loudness: loudness ?? null, keyLabel: chart?.key?.label ?? null, stripe: chart?.segments.map(({ root, quality, start, end }) => ({ root, quality, length: end - start })) ?? [],
}));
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
    // Brings the chord model, which only a song being added needs. Without a connection the song is not added, rather than kept without chords.
    const { analyseChart } = await import('../learn/chart.js');
    const { times, hashes } = fingerprint(samples);
    if (hashes.length === 0) throw new Error('no fingerprints (is the file silent?)');
    const durationS = samples.length / sampleRate;
    // Upgrade fingerprint-only records on re-import, even if the file was renamed.
    const previous = songs.find((s) => s.durationS === durationS && s.hashes.length === hashes.length
      && hashes.every((hash, i) => hash === s.hashes[i] && times[i] === s.times[i]));
    let chart;
    try {
      const { segments, key, beatSeconds } = analyseChart(samples, sampleRate);
      chart = { segments, key, beatSeconds };
    } catch {
      // Keep recognition usable even when chord analysis fails.
      chart = previous?.chart ?? null;
    }
    const song = { id: previous?.id ?? id, title, artist, durationS, addedAt: Date.now(), times, hashes, chart, loudness: loudnessCurve(samples) };
    await store.put(song);
    songs = [...songs.filter((s) => s.id !== song.id), song];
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
    result: song ? { id: song.id, title: song.title, artist: song.artist, durationS: song.durationS, position: result.position, aligned: result.aligned, chart: song.chart } : null,
  });
}

/** The saved chords of one song, sent only when it is opened. */
function chart({ requestId, id }) {
  self.postMessage({ type: 'chart', requestId, result: songs.find((song) => song.id === id)?.chart ?? null });
}

let updates = Promise.resolve();
self.onmessage = ({ data }) => {
  if (data.type === 'match') return match(data);
  if (data.type === 'chart') return chart(data);
  updates = updates.then(() => {
    if (data.type === 'init') return init();
    if (data.type === 'add') return add(data);
    if (data.type === 'remove') return remove(data);
  });
  return updates;
};

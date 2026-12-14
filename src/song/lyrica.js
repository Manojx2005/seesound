import { plainLines, fetchLyrics } from './lyrics.js';

const valid = ms => Number.isFinite(ms) && ms >= 0;

// Preserve punctuation and spacing in the original line, including scripts without spaces.
function timedWords(line) {
  if (!Array.isArray(line.words)) return [];
  let cursor = 0;
  const words = [];
  for (const word of line.words) {
    const text = word?.word ?? word?.text;
    if (typeof text !== 'string' || !text || !valid(word.start) || !valid(word.end) || word.end <= word.start) continue;
    const index = line.text.indexOf(text, cursor);
    if (index < 0) continue;
    words.push({ index, text, time: word.start / 1000, end: word.end / 1000 });
    cursor = index + text.length;
  }
  return words;
}

export function parseLyrica(response) {
  const data = response?.data;
  if (!data || (response.status && response.status !== 'success')) return null;
  const lines = Array.isArray(data.timed_lyrics) ? data.timed_lyrics : [];
  const synced = lines.filter(l => valid(l?.start_time) && typeof l.text === 'string')
    .map(l => ({
      time: l.start_time / 1000, text: l.text, words: timedWords(l),
      end: valid(l.end_time) && l.end_time > l.start_time ? l.end_time / 1000 : Infinity,
    })).sort((a, b) => a.time - b.time);
  const plain = plainLines(data.lyrics);
  if (!synced.length && !plain.length && !data.instrumental) return null;
  return { synced, plain, instrumental: Boolean(data.instrumental), source: 'Lyrica' };
}

export async function learnLyrics(artist, title, tryDirect, signal) {
  let result;
  try {
    const params = new URLSearchParams({ artist, song: title });
    const response = await fetch('/api/lyrica?' + params, { signal });
    if (response.ok) result = parseLyrica(await response.json());
  } catch { /* No local service on static deployments. */ }
  if (signal.aborted || result?.synced.length || result?.instrumental || !tryDirect) return result;
  const direct = await fetchLyrics({ artist, title }).catch(() => null);
  return direct?.synced.length ? direct : result ?? direct;
}

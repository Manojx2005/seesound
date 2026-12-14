import { decodeChord, encodeChord, UNKNOWN, wrapPitch } from './degrees.js';

const RECENT_CHORDS = 8;
const MIN_CHECK = 6;
const MIN_PREDICT = 4;
const MIN_AGREEMENT = 2 / 3;
const MIN_PREDICTION = 0.8;

function normalize(value = '') {
  return value.normalize('NFKD').toLowerCase().replace(/(\p{Script=Latin})\p{M}+/gu, '$1').normalize('NFC')
    .replace(/[’']/gu, '').replace(/[^\p{L}\p{M}\p{N}]+/gu, ' ').trim();
}

export function normalizedSongId(song) {
  const title = normalize(song?.title ?? '');
  const artist = normalize(song?.artist ?? '');
  return title && artist ? [title, artist].join('|') : null;
}

/** Each known chord pair votes for one of the 12 possible transpositions. */
function windowVotes(recent, reference, start) {
  const votes = Array(12).fill(0);
  for (let i = 0; i < recent.length; i += 1) {
    const live = recent[i];
    const chord = reference[start + i];
    if (live && chord && live.quality === chord.quality) votes[wrapPitch(live.root - chord.root)] += 1;
  }
  return votes;
}

function alignments(changes, sequence, minimum) {
  const recent = changes.slice(-RECENT_CHORDS).map((chord) => decodeChord(encodeChord(chord)));
  if (recent.length < minimum || sequence.length < recent.length) return { length: recent.length, matched: 0, next: [] };
  const reference = Array.from(sequence, (degree) => decodeChord(degree));
  let matched = 0;
  const next = new Set();
  for (let start = 0; start <= reference.length - recent.length; start += 1) {
    const end = start + recent.length;
    const votes = windowVotes(recent, reference, start);
    const score = Math.max(...votes);
    if (score === 0 || score < matched) continue;
    if (score > matched) next.clear();
    matched = score;
    for (let shift = 0; shift < votes.length; shift += 1) {
      if (votes[shift] !== matched) continue;
      const current = reference[end - 1];
      const follower = reference[end];
      const last = recent.at(-1);
      const endsTogether = last && current && current.quality === last.quality && wrapPitch(current.root + shift) === last.root;
      next.add(endsTogether && follower ? encodeChord(follower, -shift) : UNKNOWN);
    }
  }
  return { length: recent.length, matched, next: [...next] };
}

export function checkSongChords(changes, sequence) {
  if (Math.min(changes.length, sequence.length) < MIN_CHECK) return null;
  const count = Math.min(RECENT_CHORDS, sequence.length);
  const { matched, length } = alignments(changes.slice(-count), sequence, MIN_CHECK);
  const agreement = matched / length;
  return { checked: true, agreement, chordsMismatch: agreement < MIN_AGREEMENT };
}

export function alignSong(changes, sequence) {
  // Leave room for a follower even when the reference is only a short excerpt.
  const recent = changes.slice(-Math.max(MIN_PREDICT, sequence.length - 1));
  const { length, matched, next } = alignments(recent, sequence, MIN_PREDICT);
  const confidence = matched / length;
  const prediction = next.length === 1 ? decodeChord(next[0]) : null;
  if (!prediction || confidence < MIN_PREDICTION) return null;
  return { ...prediction, confidence, basis: 'song', matched, seen: 1 };
}

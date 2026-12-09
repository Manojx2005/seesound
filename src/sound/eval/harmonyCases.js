import { CHORD_QUALITIES } from '../harmony/chord.js';
import { makePhrase } from './noteCases.js';

const tonePartials = [1, .27, .12];
const MIDI_ROOT = 60;

function scoredBlock(root, quality, start, end, inversion = 0) {
  const { intervals } = CHORD_QUALITIES[quality];
  const bass = (root + (intervals[inversion] ?? inversion)) % 12;
  const notes = [
    { midi: 36 + bass, strength: .19 },
    ...intervals.map((distance) => ({ midi: MIDI_ROOT + root + distance, strength: .14 })),
  ].map(({ midi, strength }) => ({ midi, strength, partials: tonePartials, t0: start * 1000, t1: end * 1000 }));
  return { start, end, root, quality, bass, bassMidi: 36 + bass, notes };
}

const renderBlocks = (blocks, seconds, rate, cents) =>
  makePhrase(blocks.flatMap(({ notes }) => notes), seconds, rate, cents);

export function harmonyCases(rate = 48000, select = () => true) {
  const chords = Object.keys(CHORD_QUALITIES).flatMap((quality) => [0, 5].map((root) => {
    const block = scoredBlock(root, quality, .06, 2.65);
    return { id: 'chord-' + root + '-' + quality, blocks: [block], render: () => renderBlocks([block], 2.8, rate) };
  }));
  const inversions = ['major', 'minor', 'maj7', 'm7', '7'].flatMap((quality, i) => [1, 2].map((inversion) => {
    const root = i % 2 === 0 ? 0 : 5;
    const block = scoredBlock(root, quality, .06, 2.65, inversion);
    const cents = inversion === 2 ? -31.8 : 0;
    return { id: 'inversion-' + quality + '-' + inversion, blocks: [block], cents,
      render: () => renderBlocks([block], 2.8, rate, cents) };
  }));
  const keys = ['major', 'minor'].flatMap((mode) => Array.from({ length: 12 }, (_, tonic) => {
    const major = mode === 'major';
    const chordsInKey = major ? [[0, 'major'], [9, 'minor'], [5, 'major'], [7, '7'], [0, 'major']]
      : [[0, 'minor'], [8, 'major'], [5, 'minor'], [7, '7'], [0, 'minor']];
    const blocks = chordsInKey.map(([degree, quality], i) => scoredBlock((tonic + degree) % 12, quality,
      .1 + 1.05 * i, .1 + 1.05 * (i + 1) + (i === 4 ? .95 : 0)));
    const end = blocks.at(-1).end;
    return { id: 'cadence-' + mode + '-' + tonic, blocks, key: { tonic, mode }, keyAt: end - .16,
      render: () => renderBlocks(blocks, end + .15, rate) };
  }));
  const dyads = [0, 1, 2, 4, 7, 12].map((interval) => {
    const pitches = interval === 0 ? [69] : [69, 69 + interval];
    const notes = pitches.map((midi) => ({ midi, strength: .18, partials: [1, .5, 1 / 3], t0: 130, t1: 1550 }));
    return { id: 'dyad-' + interval, interval, render: () => makePhrase(notes, 1.7, rate) };
  });
  const paced = Array.from({ length: 12 }, (_, i) => {
    const roots = [0, 5, 7, 2];
    return scoredBlock(roots[i % 4], i % 4 === 3 ? 'minor' : 'major', .08 + i * .75, .08 + (i + 1) * .75);
  });
  const substituted = [[0, 'major'], [5, 'major'], [7, '7'], [0, 'major'], [1, '7'], [0, 'major']]
    .map(([root, quality], i) => scoredBlock(root, quality, .08 + i * 1.1, .08 + (i + 1) * 1.1));
  return [
    ...chords, ...inversions, ...keys, ...dyads,
    { id: 'paced', blocks: paced, sampleRateAt: 8.6, render: () => renderBlocks(paced, 9.1, rate) },
    { id: 'tritone-substitution', blocks: substituted, tensionReference: { tonic: 0, mode: 'major' },
      render: () => renderBlocks(substituted, 6.8, rate) },
  ].filter(({ id }) => select(id)).map(({ render, ...clip }) => ({ ...clip, samples: render() }));
}

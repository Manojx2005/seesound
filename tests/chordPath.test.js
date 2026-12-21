import { mkdtempSync, mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, describe, expect, it } from 'vitest';
import { CHORD_QUALITIES, chordCandidates, chordPath } from '../src/sound/harmony/chord.js';
import { chartFromEvents, offlineChords } from '../src/learn/chart.js';
import { songsIn } from '../eval/real_chords_batch.mjs';

const chroma = (pcs) => Array.from({ length: 12 }, (_, i) => (pcs.includes(i) ? 1 : 0));
const C = [0, 4, 7];
const G = [7, 11, 2];
const F = [5, 9, 0];
const obs = (pcs) => chordCandidates(chroma(pcs), null);
const frames = (pcs, count) => Array.from({ length: count }, () => obs(pcs));
// A passing sound over a held C: the F notes come in a little stronger than the C chord still ringing.
const passing = () => chordCandidates(Array.from({ length: 12 }, (_, i) => (F.includes(i) ? 1 : C.includes(i) ? 0.8 : 0)), null);
const roots = (path) => path.map((chord) => chord?.root ?? null);
const C_MAJOR = { tonic: 0, mode: 'major', label: 'C major' };

describe('chordPath (whole-file Viterbi)', () => {
  it('returns nothing for no observations', () => {
    expect(chordPath([])).toEqual([]);
  });

  it('holds a chord through a one-frame passing sound', () => {
    const path = chordPath([...frames(C, 6), passing(), ...frames(C, 6)], undefined, { changeScale: 4 });
    expect(new Set(roots(path))).toEqual(new Set([0]));
  });

  it('changes chord when the new one lasts', () => {
    const path = chordPath([...frames(C, 8), ...frames(G, 8)], undefined, { changeScale: 4 });
    expect(roots(path.slice(0, 6))).toEqual(Array(6).fill(0));
    expect(roots(path.slice(-6))).toEqual(Array(6).fill(7));
    expect(path[0]).toMatchObject({ quality: 'major', label: expect.stringContaining('C') });
  });

  it('lets a cheaper change cost follow a short chord the higher one smooths away', () => {
    const blip = [...frames(C, 6), passing(), passing(), ...frames(C, 6)];
    expect(roots(chordPath(blip, undefined, { changeScale: 0.2 }))).toContain(5);
    expect(roots(chordPath(blip, undefined, { changeScale: 6 }))).not.toContain(5);
  });

  it('keeps silence as no chord', () => {
    const silent = chordCandidates(Array(12).fill(0), null);
    expect(chordPath(frames(C, 4).concat([silent, silent, silent, silent, silent, silent]), undefined, {}).at(-1)).toBeNull();
    expect(Object.keys(CHORD_QUALITIES)).toContain('major');
  });
});

describe('file chart with whole-file smoothing', () => {
  const stream = [...frames(C, 20), passing(), ...frames(C, 9), ...frames(G, 30)]
    .map((candidates, i) => ({ type: 'chord', time: 0.1 * (i + 1), chord: null, candidates, key: C_MAJOR }));

  it('re-chooses every frame in the tracker chord shape', () => {
    const chords = offlineChords(stream, { changeScale: 4, isAllClear: true });
    expect(chords).toHaveLength(stream.length);
    expect(chords[0].chord).toMatchObject({ root: 0, quality: 'major', isClear: true });
    expect(chords.at(-1).chord).toMatchObject({ root: 7, quality: 'major' });
  });

  it('charts the smoothed chords, without the passing blip', () => {
    const offline = { changeScale: 4, lagSeconds: 0.1, isAllClear: true, minChordSeconds: 0.35 };
    const chart = chartFromEvents({ beats: [], ticks: [], chords: stream }, offline);
    expect(chart.segments.map((segment) => segment.root)).toEqual([0, 7]);
    expect(chart.segments[1].start).toBeCloseTo(2.9, 1);
  });

  it('falls back to the live chord stream when frames carry no candidates', () => {
    const live = stream.map((event) => ({ ...event, candidates: null, chord: { root: 9, quality: 'minor', isClear: true, label: 'A minor' } }));
    expect(chartFromEvents({ beats: [], ticks: [], chords: live }).segments.map((s) => s.root)).toEqual([9]);
  });
});

describe('songsIn (real-song batch)', () => {
  const dir = mkdtempSync(join(tmpdir(), 'songs-'));
  const song = (id, title, hasAudio = true) => {
    mkdirSync(join(dir, id));
    writeFileSync(join(dir, id, 'chart.json'), JSON.stringify({ title, lines: [['C', 'G']] }));
    if (hasAudio) writeFileSync(join(dir, id, 'audio.webm'), '');
  };
  song('1', 'Song / Artist');
  song('2', 'Song (初心者向け簡単コード ver.) / Artist');
  song('3', 'No audio / Artist', false);
  mkdirSync(join(dir, 'empty'));
  afterAll(() => rmSync(dir, { recursive: true, force: true }));

  it('lists songs with a sheet and audio, skipping simplified sheets', () => {
    expect(songsIn(dir).map((s) => [s.id, s.audio])).toEqual([['1', 'audio.webm']]);
  });
});

// @vitest-environment jsdom
import { afterEach, expect, it, vi } from 'vitest';
import { act, cleanup, render, renderHook, screen } from '@testing-library/react';
import { useLibrary } from '../src/hooks/useLibrary.js';
import { decodeFile } from '../src/audio/decode.js';
import { IDBFactory } from 'fake-indexeddb';
import { createLibraryStore } from '../src/library/store.js';
import { libraryHit } from '../src/song/sources.js';
import { PlayAlong } from '../src/learn/PlayAlong.jsx';
import { LibraryPanel } from '../src/components/LibraryPanel.jsx';
import { initialHarmony } from '../src/harmony/state.js';
import { addClicks, beatTimes, tones } from './fixtures/synth.js';
import { shortName } from '../src/harmony/theory.js';

vi.mock('../src/audio/decode.js', () => ({ decodeFile: vi.fn() }));
afterEach(() => { cleanup(); vi.restoreAllMocks(); vi.unstubAllGlobals(); vi.resetModules(); });

it('decodes batch imports one at a time and continues after a failed file', async () => {
  const sent = [];
  const worker = { postMessage: (message) => sent.push(message), terminate: vi.fn() };
  vi.stubGlobal('Worker', class { constructor() { return worker; } });
  decodeFile.mockResolvedValue({ samples: new Float32Array(20), sampleRate: 22050, seconds: 0.001 });
  const { result } = renderHook(useLibrary);
  let batch;
  await act(async () => { batch = result.current.addFiles([{ name: '夜.mp3' }, { name: 'गीत.mp3' }]); });
  expect(sent.map((m) => m.type)).toEqual(['init', 'add']);
  await act(async () => worker.onmessage({ data: { type: 'add-error', id: sent[1].id, message: 'Silent' } }));
  expect(result.current.error).toBe('Silent');
  expect(sent[2].title).toBe('गीत');
  await act(async () => {
    worker.onmessage({ data: { type: 'added', id: sent[2].id } });
    await batch;
  });
  expect(result.current.adding).toEqual([]);
});

it('forwards saved charts and releases pending matches and imports on worker failure', async () => {
  const worker = { postMessage: vi.fn(), terminate: vi.fn() };
  vi.stubGlobal('Worker', class { constructor() { return worker; } });
  const { result } = renderHook(useLibrary);
  act(() => worker.onmessage({ data: { type: 'songs', songs: [{ id: 'jp', chordCount: 2 }] } }));
  expect(result.current.songs[0].chordCount).toBe(2);
  const match = result.current.match(new Float32Array(20));
  worker.onmessage({ data: { type: 'match', requestId: 1, result: { chart } } });
  expect(await match).toEqual({ chart });
  result.current.removeSong('jp');
  expect(worker.postMessage).toHaveBeenCalledWith({ type: 'remove', id: 'jp' });
  decodeFile.mockResolvedValueOnce({ seconds: 1300 });
  await act(async () => result.current.addFiles([{ name: 'album.mp3' }]));
  expect(result.current.error).toContain('20 minutes');
  decodeFile.mockResolvedValue({ samples: new Float32Array(20), sampleRate: 22050, seconds: 0.001 });
  let batch;
  await act(async () => { batch = result.current.addFiles([{ name: 'a.mp3' }, { name: 'b.mp3' }]); });
  const pending = result.current.match(new Float32Array(20));
  act(() => worker.onerror({ message: 'Crash' }));
  await batch;
  expect(await pending).toBeNull();
  expect(await result.current.match(new Float32Array(20))).toBeNull();
  expect(result.current.adding).toEqual([]);
});

const chart = { key: { tonic: 0, mode: 'major' }, beatSeconds: 0.5, segments: [
  { start: 0, end: 4, root: 0, quality: 'major' }, { start: 4, end: 8, root: 9, quality: 'minor' },
] };

it('uses the matched recording position even without a title match or live chord history', () => {
  const now = Date.now();
  const hit = libraryHit({ id: 'jp', title: '夜', position: 2, durationS: 8, chart }, 8, now);
  expect(hit.libraryId).toBe('jp');
  const props = { harmony: initialHarmony, isListening: true, chart: { status: 'none' } };
  const { container, rerender } = render(<PlayAlong {...props} libraryMatch={hit} />);
  expect(container.querySelectorAll('.chord-card-name')[1].textContent).toBe('Am');
  rerender(<PlayAlong {...props} libraryMatch={{ ...hit, identifiedAt: now - 20000 }} />);
  expect(container.querySelectorAll('.chord-card-name')[1].textContent.trim()).toBe('');
});

it('shows extraction outcomes and explains how to update older recordings', () => {
  const songs = [2, 0, undefined].map((chordCount, id) => ({ id, chordCount, title: String(id), durationS: 40 }));
  render(<LibraryPanel library={{ songs, adding: [] }} />);
  expect(screen.getByText(/2 chords saved/i)).toBeTruthy();
  expect(screen.getByText(/no clear chords/i)).toBeTruthy();
  expect(screen.getByText(/re-add/i)).toBeTruthy();
});

it('persists a real chart with the fingerprint, upgrades a duplicate and removes both together', async () => {
  const db = new IDBFactory();
  vi.stubGlobal('indexedDB', db);
  const messages = [];
  vi.stubGlobal('self', { postMessage: (message) => messages.push(message) });
  await import('../src/model/library.worker.js');
  const send = (data) => self.onmessage({ data });
  const rate = 22050;
  const samples = new Float32Array(rate * 10);
  [[60,64,67],[57,60,64],[53,57,60],[55,59,62],[60,64,67]].forEach((notes, i) =>
    samples.set(tones(notes, 2, rate), i * rate * 2));
  addClicks(samples, beatTimes(120, 9.99, 0), rate);
  const input = { type: 'add', id: 'first', title: 'हिन्दी', samples, sampleRate: rate };
  await send({ type: 'init' });
  await send({ ...input, samples: new Float32Array(rate) });
  expect(messages.at(-1).type).toBe('add-error');
  vi.spyOn(await import('../src/learn/chart.js'), 'analyseChart').mockImplementationOnce(() => { throw new Error('analysis'); });
  await send(input);
  expect(messages.at(-2).songs[0].chartFailed).toBe(true);
  await send({ type: 'match', requestId: 0, samples });
  expect(messages.at(-1).result).toMatchObject({ id: input.id, chart: null });
  await send(input);
  const [record] = await createLibraryStore(db).all();
  expect(record.hashes.length).toBeGreaterThan(0);
  expect(record.chart.segments.map(shortName)).toContain('Am');
  expect(record).not.toHaveProperty('samples');
  expect(record.chart).not.toHaveProperty('beats');
  await send({ type: 'init' });
  await send({ type: 'match', requestId: 1, samples: samples.slice(0, rate * 8) });
  expect(messages.at(-1).result.chart).toEqual(record.chart);
  expect(messages.at(-1).result.position).toBeCloseTo(8, 1);
  const legacy = { ...record };
  delete legacy.chart;
  await createLibraryStore(db).put(legacy);
  await send({ type: 'init' });
  await send({ ...input, id: 'second' });
  expect(await createLibraryStore(db).all()).toMatchObject([{ id: record.id, chart: record.chart }]);
  await send({ type: 'remove', id: record.id });
  expect(await createLibraryStore(db).all()).toEqual([]);
}, 20000);

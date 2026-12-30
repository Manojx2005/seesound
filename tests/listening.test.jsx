// @vitest-environment jsdom
// What a sound needs is fetched after the page is shown: a lost connection is said in words, and the next press tries again.
import { act, renderHook } from '@testing-library/react';
import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { createLateReceiver } from '../src/sound/lens.worker.js';
import { t } from '../src/ui/i18n/index.js';

const settle = () => act(async () => { await new Promise((resolve) => { setTimeout(resolve, 0); }); });

afterEach(() => { vi.doUnmock('../src/harmony/listeningParts.js'); vi.doUnmock('../src/audio/audioEngine.js'); vi.unstubAllGlobals(); vi.resetModules(); });
beforeEach(() => vi.resetModules());

test('listening without a connection says so, closes the sound, and works at the next press', async () => {
  let isOnline = false;
  const engines = [];
  vi.stubGlobal('Worker', class { postMessage() {} terminate() {} });
  vi.doMock('../src/harmony/listeningParts.js', () => {
    if (!isOnline) throw new Error('Failed to fetch');
    return { createHarmonyTracker: () => ({ push: () => [], reset() {}, elapsed: () => 0 }), styleEmbeddings: { prompts: [] } };
  });
  vi.doMock('../src/audio/audioEngine.js', () => ({ createAudioEngine: async () => {
    const engine = { sampleRate: 48000, useMicrophone: vi.fn(async () => {}), stop: vi.fn(), close: vi.fn(async () => {}) };
    engines.push(engine);
    return engine;
  } }));
  const { useGenreListener } = await import('../src/hooks/useGenreListener.js');
  const { result } = renderHook(() => useGenreListener(vi.fn()));

  act(() => { result.current.startMicrophone(); });
  await vi.waitFor(() => expect(result.current.session.status).toBe('error'));
  expect(result.current.session.error).toBe(t('error.modelLoad'));
  expect(engines[0].close).toHaveBeenCalled();
  expect(engines[0].useMicrophone).not.toHaveBeenCalled();

  isOnline = true;
  vi.doMock('../src/harmony/listeningParts.js', () => ({ createHarmonyTracker: () => ({ push: () => [], reset() {}, elapsed: () => 0 }), styleEmbeddings: { prompts: [] } }));
  act(() => { result.current.startMicrophone(); });
  await vi.waitFor(() => expect(result.current.session.status).toBe('listening'));
  expect(engines).toHaveLength(2);
});

test('the lens gets what came while it was loading, in order', async () => {
  const heard = [];
  const receive = createLateReceiver(async () => (message) => heard.push(message.n));
  [1, 2, 3].forEach((n) => receive({ n }));
  await settle();
  receive({ n: 4 });
  expect(heard).toEqual([1, 2, 3, 4]);
});

test('after a failed load the lens still knows which sound it is', async () => {
  const heard = [];
  let tries = 0;
  const receive = createLateReceiver(async () => {
    tries += 1;
    if (tries === 1) throw new Error('offline');
    return (message) => heard.push(message);
  });
  receive({ type: 'reset', generation: 1 });
  receive({ type: 'chunk', n: 1 });
  await settle();
  receive({ type: 'chunk', n: 2 });
  await settle();
  expect(heard).toEqual([{ type: 'reset', generation: 1 }, { type: 'chunk', n: 2 }]);
});

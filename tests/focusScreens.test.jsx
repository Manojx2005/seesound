// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, test, vi } from 'vitest';
import { HeardSheet } from '../src/components/HeardSheet.jsx';
import { SettingsSheet } from '../src/components/SettingsSheet.jsx';
import { Explore } from '../src/components/explore/Explore.jsx';
import { moodPoint } from '../src/components/explore/MoodMap.jsx';
import { followPlayback } from '../src/hooks/useGenreListener.js';
import { initialHarmony } from '../src/harmony/state.js';
import { chordPitches, parseKeyLabel } from '../src/harmony/theory.js';
import { Sheet } from '../src/ui/Sheet.jsx';
import { getLang, setLang, t } from '../src/ui/i18n/index.js';

afterEach(() => { cleanup(); setLang('en'); });

describe('Sheet', () => {
  test('is a titled dialog that its close button closes', async () => {
    const onClose = vi.fn();
    render(<Sheet title="Settings" onClose={onClose}><p>inside</p></Sheet>);
    const dialog = screen.getByRole('dialog', { name: 'Settings' });
    expect(dialog.textContent).toContain('inside');
    fireEvent.click(screen.getByRole('button', { name: 'Close' }));
    await vi.waitFor(() => expect(onClose).toHaveBeenCalledOnce());
  });

  test('closes once, after it has left, however often it is asked', async () => {
    const onClose = vi.fn();
    render(<Sheet title="Settings" onClose={onClose}><p>inside</p></Sheet>);
    const dialog = screen.getByRole('dialog', { name: 'Settings' });
    let end;
    dialog.animate = vi.fn(() => ({ finished: new Promise((resolve) => { end = resolve; }) }));
    fireEvent.click(screen.getByRole('button', { name: 'Close' }));
    fireEvent.click(screen.getByRole('button', { name: 'Close' }));
    expect(dialog.animate).toHaveBeenCalledOnce();
    expect(onClose).not.toHaveBeenCalled();
    end();
    await vi.waitFor(() => expect(onClose).toHaveBeenCalledOnce());
  });
});

describe('SettingsSheet', () => {
  test('changes the language', () => {
    render(<SettingsSheet model={{ runtime: 'webgpu' }} display={null} inputs={[]} inputId="" onChooseInput={vi.fn()} isFlashOn onFlash={vi.fn()} labHref="/lab" onClose={vi.fn()} />);
    fireEvent.click(screen.getByRole('button', { name: '日本語' }));
    expect(getLang()).toBe('ja');
  });

  test('saves memory when asked, remembers it, and no screen waits for a style that will not come', () => {
    render(<SettingsSheet model={{ runtime: 'webgpu' }} display={null} inputs={[]} inputId="" onChooseInput={vi.fn()} isFlashOn onFlash={vi.fn()} labHref="/lab" onClose={vi.fn()} />);
    const saver = screen.getByRole('switch', { name: t('saver.title') });
    expect(saver.checked).toBe(false);
    fireEvent.click(saver);
    expect(saver.checked).toBe(true);
    expect(localStorage.getItem('seesound.saveMemory')).toBe('on');
    const { container } = render(<HeardSheet display={null} styleStatus="loading" onClose={vi.fn()} />);
    expect(container.ownerDocument.body.textContent).toContain(t('saver.off'));
    expect(container.ownerDocument.body.textContent).not.toContain(t('genres.empty'));
    fireEvent.click(saver);
    expect(localStorage.getItem('seesound.saveMemory')).toBe('off');
  });
});

describe('moodPoint', () => {
  const heard = (valence, arousal) => [{ frame: { t: 0, params: { 'affect.valence': { raw: valence, value: valence, conf: 1 }, 'affect.arousal': { raw: arousal, value: arousal, conf: 1 } } } }];

  test('is unknown before anything is heard', () => {
    expect(moodPoint([])).toBeNull();
  });

  test('puts happy music to the right of sad music, inside the map', () => {
    const [sad, happy] = [heard(0.2, 0.5), heard(0.8, 0.5)] // params are already normalised to 0–1
      .map(moodPoint);
    expect(happy.happy).toBeGreaterThan(sad.happy);
    expect([sad.happy, sad.energy, happy.happy, happy.energy].every((v) => v >= 0 && v <= 1)).toBe(true);
  });
});

describe('Explore', () => {
  const store = { subscribe: () => () => {}, snapshot: () => [] };
  const show = (instruments, onOpen = vi.fn()) => render(<Explore store={store} instruments={instruments} harmony={initialHarmony} onOpen={onOpen} />);

  test('shows the strongest instruments, or says why there are none', () => {
    show([{ id: 'guitar', score: 0.8 }]);
    expect(screen.getByText('Guitar')).toBeTruthy();
    cleanup();
    show([]);
    expect(screen.getByText('None stands out yet')).toBeTruthy();
    cleanup();
    show(null);
    expect(screen.getByText('A few seconds, please')).toBeTruthy();
  });

  test('each fact opens its own readings, and one button opens all of them', () => {
    const onOpen = vi.fn();
    show(null, onOpen);
    fireEvent.click(screen.getByRole('button', { name: 'Speed' }));
    fireEvent.click(screen.getByRole('button', { name: 'All details' }));
    expect(onOpen.mock.calls).toEqual([['rhythm'], [null]]);
  });
});

describe('playing a song again', () => {
  test('listens again after the end, and leaves a stopped session alone', () => {
    const element = new EventTarget();
    let session = { status: 'listening', source: 'song.mp3' };
    followPlayback(element, (change) => { session = change(session); });
    element.dispatchEvent(new Event('ended'));
    expect(session.status).toBe('ended');
    element.dispatchEvent(new Event('play'));
    expect(session).toEqual({ status: 'listening', source: 'song.mp3' });
    session = { ...session, status: 'stopped' };
    element.dispatchEvent(new Event('play'));
    element.dispatchEvent(new Event('ended'));
    expect(session.status).toBe('stopped');
  });
});

describe('key and chord helpers', () => {
  test('reads a key label, and nothing from anything else', () => {
    expect(parseKeyLabel('F♯ minor')).toMatchObject({ name: 'F♯', mode: 'minor' });
    expect(parseKeyLabel(null)).toBeNull();
    expect(parseKeyLabel('noise')).toBeNull();
  });

  test('lists the notes of a chord from its root', () => {
    expect(chordPitches({ root: 9, quality: 'minor' })).toEqual([9, 0, 4]);
    expect(chordPitches({ root: 7, quality: 'major' })).toEqual([7, 11, 2]);
  });
});

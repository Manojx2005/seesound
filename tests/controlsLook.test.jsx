// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, renderHook, screen } from '@testing-library/react';
import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { AudioPlayer } from '../src/components/AudioPlayer.jsx';
import { useHashTab } from '../src/components/nav/useHashTab.js';
import { clock } from '../src/ui/TimeSlider.jsx';
import { setLang } from '../src/ui/i18n/index.js';
import { withViewTransition } from '../src/ui/viewTransition.js';

beforeEach(() => setLang('en'));
afterEach(() => { cleanup(); delete document.startViewTransition; vi.unstubAllGlobals(); });

function fakePlayer(duration = 200) {
  const events = new EventTarget();
  const player = Object.assign(events, { currentTime: 0, duration, paused: true });
  const emit = (name) => act(() => { events.dispatchEvent(new Event(name)); });
  player.play = vi.fn(async () => { player.paused = false; emit('play'); });
  player.pause = vi.fn(() => { player.paused = true; emit('pause'); });
  player.emit = emit;
  return player;
}

describe('AudioPlayer', () => {
  it('plays, pauses and follows the file', () => {
    const player = fakePlayer();
    render(<AudioPlayer element={player} />);
    fireEvent.click(screen.getByRole('button', { name: 'Play' }));
    fireEvent.click(screen.getByRole('button', { name: 'Pause' }));
    expect(player.pause).toHaveBeenCalledOnce();
    player.currentTime = 65;
    player.emit('timeupdate');
    expect(screen.getByRole('slider').getAttribute('aria-valuetext')).toBe('1:05');
    expect(screen.getByText('3:20')).toBeTruthy();
  });

  it('moves through the file with the slider', () => {
    const player = fakePlayer();
    render(<AudioPlayer element={player} />);
    fireEvent.change(screen.getByRole('slider', { name: 'Position in the file' }), { target: { value: '90' } });
    expect(player.currentTime).toBe(90);
  });

  it('waits, disabled, until the length is known, and offers mute only when it can mute', () => {
    const onMute = vi.fn();
    const { rerender } = render(<AudioPlayer element={fakePlayer(NaN)} />);
    expect(screen.getByRole('slider').disabled).toBe(true);
    expect(clock(NaN)).toBe('–:––');
    expect(screen.queryByRole('button', { name: 'Mute' })).toBeNull();
    rerender(<AudioPlayer element={fakePlayer()} onMute={onMute} />);
    fireEvent.click(screen.getByRole('button', { name: 'Mute' }));
    fireEvent.click(screen.getByRole('button', { name: 'Mute' }));
    expect(onMute.mock.calls).toEqual([[true], [false]]);
  });
});

describe('page transitions', () => {
  const startTransition = () => vi.fn((change) => { change(); return { ready: Promise.resolve() }; });

  it('cross-fades when the browser can, and changes at once when it cannot', () => {
    const change = vi.fn();
    withViewTransition(change);
    document.startViewTransition = startTransition();
    withViewTransition(change);
    expect(document.startViewTransition).toHaveBeenCalledOnce();
    expect(change).toHaveBeenCalledTimes(2);
  });

  it('skips the motion for people who ask for less of it', () => {
    vi.stubGlobal('matchMedia', () => ({ matches: true }));
    document.startViewTransition = startTransition();
    const change = vi.fn();
    withViewTransition(change);
    expect(change).toHaveBeenCalledOnce();
    expect(document.startViewTransition).not.toHaveBeenCalled();
  });

  it('lets the parts of a page rise by themselves only when it did not come in a transition', () => {
    document.body.innerHTML = '<div class="app"><main><p></p></main></div>';
    const part = document.querySelector('p');
    withViewTransition(() => {});
    expect(part.hasAttribute('data-arrived')).toBe(false);
    document.startViewTransition = startTransition();
    withViewTransition(() => {});
    expect(part.hasAttribute('data-arrived')).toBe(true);
    document.body.innerHTML = '';
    const css = readFileSync('src/styles/motion.css', 'utf8');
    expect(css.indexOf('[data-arrived] { animation: none')).toBeGreaterThan(css.indexOf('.live-stage { animation-name')); // equally specific: the last one counts
  });

  it('comes from the side of the chosen tab, and leaves a scrolled page where it was', () => {
    document.startViewTransition = startTransition();
    vi.stubGlobal('scrollTo', vi.fn());
    const TABS = ['listen', 'details', 'learn'];
    renderHook(() => useHashTab(TABS));
    const go = (hash) => {
      act(() => { location.hash = hash; window.dispatchEvent(new HashChangeEvent('hashchange')); });
      return document.documentElement.dataset.way;
    };
    expect(go('learn')).toBe('next');
    vi.stubGlobal('scrollY', 300);
    expect(go('details')).toBe('back');
    expect(document.documentElement.style.getPropertyValue('--old-page-at')).toBe('-300px');
    vi.stubGlobal('scrollY', 0);
    expect(go('nope')).toBe('back'); // unknown: the first tab
    expect(document.documentElement.style.getPropertyValue('--old-page-at')).toBe('0px');
    expect(go('listen')).toBe('same');
    location.hash = '';
  });

  it('changes tab inside a transition', () => {
    document.startViewTransition = startTransition();
    const TABS = ['listen', 'learn'];
    const { result } = renderHook(() => useHashTab(TABS));
    act(() => { location.hash = 'learn'; window.dispatchEvent(new HashChangeEvent('hashchange')); });
    expect(result.current[0]).toBe('learn');
    expect(document.startViewTransition).toHaveBeenCalled();
    location.hash = '';
  });
});

describe('native controls', () => {
  const files = readdirSync('src', { recursive: true }).filter((name) => name.endsWith('.jsx') && !name.includes('vision-lab'));
  const source = files.map((name) => readFileSync(join('src', name), 'utf8')).join('\n');

  it('never shows a dropdown, fold or slider in the browser’s own look', () => {
    expect(source.match(/<select(?! className="select")/g)).toBeNull();
    expect(source.match(/<details(?! className="(fold|ar-help))/g)).toBeNull();
    expect(source.match(/type="range"/g)).toHaveLength(1); // ui/Range.jsx
  });
});

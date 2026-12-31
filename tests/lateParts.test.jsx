// @vitest-environment jsdom
// The pages behind the first screen are fetched later: nothing flashes once they are here, and a failed load is said in words and can be tried again.
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { flushSync } from 'react-dom';
import { createRoot } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import App from '../src/App.jsx';
import { LatePage, LateSheet } from '../src/ui/LatePart.jsx';
import { createPart } from '../src/ui/latePart.js';
import { explorePart, loadAhead, playPart, songsPart } from '../src/ui/parts.js';
import { t } from '../src/ui/i18n/index.js';

const settle = () => act(async () => { await Promise.resolve(); });
/** A part whose file comes, or fails, when the test says so. */
function makePart() {
  const asked = [];
  const part = createPart(vi.fn(() => new Promise((resolve, reject) => { asked.push({ resolve, reject }); })));
  return { part, asked };
}
const Page = () => <main>Here</main>;

afterEach(() => { cleanup(); vi.useRealTimers(); });

describe('a late page', () => {
  const show = (part) => render(<LatePage part={part} tab="songs">{({ Page: Late }) => <Late />}</LatePage>);

  test('is fetched when it is shown, and holds the place of the tab meanwhile', async () => {
    vi.useFakeTimers();
    const { part, asked } = makePart();
    const { container } = show(part);
    expect(asked).toHaveLength(1);
    expect(container.querySelector('#view-songs[role=tabpanel]').textContent).toBe(''); // a word would only flash
    act(() => { vi.advanceTimersByTime(400); });
    expect(screen.getByRole('status').textContent).toBe(t('status.loading'));
    asked[0].resolve({ Page });
    await settle();
    expect(container.textContent).toBe('Here');
  });

  test('is drawn at once when it was fetched before', async () => {
    const { part, asked } = makePart();
    part.load();
    asked[0].resolve({ Page });
    await part.load();
    globalThis.IS_REACT_ACT_ENVIRONMENT = false; // as a change of page draws it, in one go
    const place = document.createElement('div');
    const root = createRoot(place);
    flushSync(() => root.render(<LatePage part={part} tab="songs">{({ Page: Late }) => <Late />}</LatePage>));
    expect(place.textContent).toBe('Here');
    root.unmount();
    globalThis.IS_REACT_ACT_ENVIRONMENT = true;
    expect(asked).toHaveLength(1);
  });

  test('that did not come can be tried again', async () => {
    const { part, asked } = makePart();
    show(part);
    asked[0].reject(new TypeError('Failed to fetch'));
    await settle();
    expect(screen.getByRole('alert').textContent).toBe(t('error.modelLoad'));
    const again = screen.getByRole('button', { name: t('arQr.retry') });
    again.focus();
    fireEvent.click(again);
    expect(asked).toHaveLength(2);
    expect(screen.queryByRole('alert')).toBeNull();
    expect(document.activeElement).toBe(again);
    asked[1].reject(new TypeError('Failed to fetch'));
    await settle();
    expect(screen.getByRole('alert')).toBeTruthy();
    fireEvent.click(again);
    asked[2].resolve({ Page });
    await settle();
    expect(screen.getByText('Here')).toBeTruthy();
  });

  test('says nothing of a failure while it was fetched ahead', async () => {
    const { part, asked } = makePart();
    const ahead = part.load();
    asked[0].reject(new TypeError('Failed to fetch'));
    await ahead;
    show(part);
    expect(asked).toHaveLength(2);
    expect(screen.queryByRole('alert')).toBeNull();
  });
});

test('a late sheet that did not come is a sheet with its own name, which can be closed', async () => {
  const { part, asked } = makePart();
  const onClose = vi.fn();
  const { container } = render(<LateSheet part={part} title="Settings" onClose={onClose}>{({ Page: Late }) => <Late />}</LateSheet>);
  expect(container.querySelector('dialog')).toBeNull();
  asked[0].reject(new TypeError('Failed to fetch'));
  await settle();
  expect(container.querySelector('dialog h2').textContent).toBe('Settings');
  fireEvent.click(screen.getByRole('button', { name: t('sheet.close') }));
  await vi.waitFor(() => expect(onClose).toHaveBeenCalled());
});

describe('the app', () => {
  beforeEach(() => { vi.stubGlobal('Worker', class { postMessage() {} terminate() {} }); });
  afterEach(() => { vi.unstubAllGlobals(); location.hash = ''; });

  test('starts without the other pages, fetches one at a touch of its tab, and shows it', async () => {
    const { container } = render(<App />);
    expect([songsPart, playPart, explorePart].map((part) => part.status())).toEqual(['waiting', 'waiting', 'waiting']);
    fireEvent.pointerDown(container.querySelector('#tab-learn'));
    await act(() => playPart.load());
    expect(playPart.status()).toBe('ready');
    expect(songsPart.status()).toBe('waiting');
    act(() => { container.querySelector('#tab-learn').click(); });
    await vi.waitFor(() => expect(container.querySelector('#view-learn.learn-view')).toBeTruthy());
    for (const [tab, part, inside] of [['songs', songsPart, '.library'], ['details', explorePart, '.explore']]) {
      act(() => { container.querySelector(`#tab-${tab}`).click(); });
      await act(() => part.load());
      await vi.waitFor(() => expect(container.querySelector(`#view-${tab} ${inside}`)).toBeTruthy());
    }
  });

  test('a touch beside the buttons fetches nothing', () => {
    const load = vi.spyOn(songsPart, 'load');
    loadAhead({ target: document.body });
    loadAhead({ target: document });
    expect(load).not.toHaveBeenCalled();
  });
});

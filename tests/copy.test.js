import { describe, expect, test } from 'vitest';
import { summarize } from '../src/genre/scoring.js';
import { headline, statusLine } from '../src/ui/copy.js';

const ready = { status: 'ready', loaded: 0, total: 0, error: null };
const session = (status, extra = {}) => ({ status, source: null, error: null, ...extra });

describe('statusLine', () => {
  test('shows model download progress in MB', () => {
    const line = statusLine({ status: 'loading', loaded: 45e6, total: 91e6 }, session('idle'));
    expect(line.text).toContain('45 of 91 MB');
  });

  test('shows a plain loading message before sizes are known', () => {
    expect(statusLine({ status: 'loading', loaded: 0, total: 0 }, session('idle')).text).toBe('Getting ready…');
  });

  test('hides tiny totals instead of showing "0 of 0 MB"', () => {
    const line = statusLine({ status: 'loading', loaded: 2e3, total: 3e3 }, session('idle'));
    expect(line.text).not.toContain('MB');
  });

  test('while listening during the download, says analysis will start soon', () => {
    const line = statusLine({ status: 'loading', loaded: 21e6, total: 91e6 }, session('listening'));
    expect(line).toEqual({ text: 'Getting ready… 21 of 91 MB', tone: 'live' });
    expect(statusLine({ status: 'loading', loaded: 0, total: 0 }, session('silent')).text).toBe('Getting ready…');
  });

  test('a model error is said while nothing is listening', () => {
    const line = statusLine({ status: 'error', error: 'boom' }, { status: 'stopped' });
    expect(line).toEqual({ text: 'boom', tone: 'error' });
  });

  test.each([
    ['idle', 'Ready', 'idle'],
    ['starting', 'Starting…', 'idle'],
    ['listening', 'Listening', 'live'],
    ['silent', 'Quiet right now', 'live'],
    ['ended', 'Finished', 'idle'],
    ['stopped', 'Stopped', 'idle'],
  ])('session %s → "%s"', (status, text, tone) => {
    expect(statusLine(ready, session(status))).toEqual({ text, tone });
  });

  test('session errors show their message', () => {
    expect(statusLine(ready, session('error', { error: 'no mic' }))).toEqual({ text: 'no mic', tone: 'error' });
  });
});

describe('headline', () => {
  test('waiting state before any audio', () => {
    expect(headline(null, session('idle')).title).toBe('Waiting for music');
  });

  test('asks for a moment while collecting audio', () => {
    expect(headline(null, session('listening', { source: 'microphone' }))).toMatchObject({ title: 'Listening…', subtitle: 'A few seconds, please' });
  });

  test('no-music and unclear states', () => {
    expect(headline(summarize({ Music: 0.1 }), session('listening')).title).toBe('No music yet');
    expect(headline(summarize({ Music: 0.9, Jazz: 0.01 }), session('listening')).title).toBe('Hard to tell');
  });

  test('clear music shows the family in its colour and the top genres', () => {
    const result = headline(summarize({ Music: 0.9, Techno: 0.6, 'House music': 0.4, Jazz: 0.1 }), session('listening'));
    expect(result.title).toBe('Electronic');
    expect(result.subtitle).toBe('Techno · House · Jazz');
    expect(result.color).toMatch(/^#/);
  });
});

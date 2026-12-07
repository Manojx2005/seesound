import { describe, expect, test } from 'vitest';
import { summarize } from '../src/genre/scoring.js';
import { auraStrengths, headline, statusLine } from '../src/ui/copy.js';

const ready = { status: 'ready', loaded: 0, total: 0, error: null };
const session = (status, extra = {}) => ({ status, source: null, error: null, ...extra });

describe('statusLine', () => {
  test('shows model download progress in MB', () => {
    const line = statusLine({ status: 'loading', loaded: 45e6, total: 91e6 }, session('idle'));
    expect(line.text).toContain('45 of 91 MB');
  });

  test('shows a plain loading message before sizes are known', () => {
    expect(statusLine({ status: 'loading', loaded: 0, total: 0 }, session('idle')).text).toBe('Loading the listening model… You can start listening now.');
  });

  test('hides tiny totals instead of showing "0 of 0 MB"', () => {
    const line = statusLine({ status: 'loading', loaded: 2e3, total: 3e3 }, session('idle'));
    expect(line.text).not.toContain('MB');
  });

  test('while listening during the download, says analysis will start soon', () => {
    const line = statusLine({ status: 'loading', loaded: 21e6, total: 91e6 }, session('listening'));
    expect(line).toEqual({ text: 'Listening. Analysis starts once the model has downloaded (21 of 91 MB).', tone: 'live' });
    expect(statusLine({ status: 'loading', loaded: 0, total: 0 }, session('silent')).text).toBe('Listening. Analysis starts once the model has downloaded.');
  });

  test('model errors win over session state', () => {
    const line = statusLine({ status: 'error', error: 'boom' }, session('listening'));
    expect(line).toEqual({ text: 'boom', tone: 'error' });
  });

  test.each([
    ['idle', 'Ready', 'idle'],
    ['starting', 'Starting audio…', 'idle'],
    ['listening', 'Listening', 'live'],
    ['silent', 'Listening… it’s silent right now', 'live'],
    ['ended', 'The file finished playing', 'idle'],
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
    expect(headline(null, session('idle')).title).toBe('Waiting for sound');
  });

  test('names the source while collecting audio', () => {
    expect(headline(null, session('listening', { source: 'microphone' })).subtitle).toContain('live sound');
    expect(headline(null, session('silent', { source: 'song.mp3' })).subtitle).toContain('“song.mp3”');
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

describe('auraStrengths', () => {
  test('the leading family glows most and a silent family not at all', () => {
    const strengths = auraStrengths([
      { id: 'rock', score: 0.6 },
      { id: 'jazz', score: 0.3 },
      { id: 'pop', score: 0 },
    ]);
    expect(strengths.rock).toBe(1);
    expect(strengths.jazz).toBeCloseTo(0.225); // (0.3/0.6)² × min(1, 0.3×3)
    expect(strengths.pop).toBe(0);
  });

  test('a weak leader stays dim', () => {
    expect(auraStrengths([{ id: 'rock', score: 0.1 }]).rock).toBeCloseTo(0.3);
  });
});

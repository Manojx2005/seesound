import { describe, expect, test } from 'vitest';
import { summarize } from '../src/genre/scoring.js';
import { applySong, genreRows, headlineCandidate } from '../src/ui/display.js';

const session = { status: 'listening', source: 'microphone' };
const ast = summarize({ Music: 0.9, 'Electronic music': 0.3, Techno: 0.2, 'Pop music': 0.1 });

describe('headlineCandidate', () => {
  test('uses the plain states before music is clear', () => {
    expect(headlineCandidate({ summary: null, session })).toMatchObject({ key: 'state:listening', title: 'Listening…' });
    expect(headlineCandidate({ summary: summarize({ Music: 0.1 }), session })).toMatchObject({ key: 'state:no-music', title: 'No music yet' });
  });

  test('names the genre family and the likeliest genres', () => {
    expect(headlineCandidate({ summary: ast, session })).toMatchObject({ title: 'Electronic', subtitle: 'Electronic · Techno' });
  });

  test('adds the Japanese style when it is switched on', () => {
    const japanese = { japanese: 0.8, top: { id: 'enka', label: 'Enka' }, ranked: [] };
    const h = headlineCandidate({ summary: ast, session, japanese, isJapanese: true });
    expect(h.subtitle).toBe('Japanese · Enka · Electronic · Techno');
    expect(h.key).toContain('Japanese · Enka');
    expect(headlineCandidate({ summary: ast, session, japanese, isJapanese: false }).subtitle).toBe('Electronic · Techno');
  });
});

describe('"Hard to tell" only when nothing is known', () => {
  const unclear = summarize({ Music: 0.9, Techno: 0.02, 'House music': 0.015 });

  test('the quick model guess is shown, marked as not certain', () => {
    expect(unclear.state).toBe('unclear');
    expect(headlineCandidate({ summary: unclear, session })).toMatchObject({ title: 'Electronic', subtitle: 'Not certain yet · Techno · House' });
  });

  test('"Hard to tell" and "No music yet" remain when nothing is known', () => {
    expect(headlineCandidate({ summary: summarize({ Music: 0.9 }), session }).title).toBe('Hard to tell');
    expect(headlineCandidate({ summary: summarize({ Music: 0.1, Techno: 0.5 }), session }).title).toBe('No music yet');
  });

  test('an identified song replaces a plain state line with its title and artist', () => {
    const plain = { headline: { key: 'state:unclear', title: 'Hard to tell', subtitle: 'It’s music, but no genre stands out yet.', color: null }, glow: [] };
    const out = applySong(plain, { song: { title: 'Plastic Love', artist: 'Mariya Takeuchi' }, genre: { label: 'J-Pop', family: { id: 'pop', color: '#ff5fa2' }, isJapanese: true } });
    expect(out.headline).toMatchObject({ title: 'J-Pop', subtitle: 'Plastic Love · Mariya Takeuchi' });
  });
});

describe('headline order', () => {
  test('follows the steady list order and puts unknown labels last', () => {
    const astOrdered = headlineCandidate({ summary: ast, session, order: ['Techno', 'Electronic music'] });
    expect(astOrdered.subtitle).toBe('Techno · Electronic');
    expect(astOrdered.key).toBe('ast:electronic|Techno · Electronic');
  });
});

describe('genreRows', () => {
  test('lists the genres with their family, and nothing before a result', () => {
    expect(genreRows(ast)[0]).toMatchObject({ name: 'Electronic', group: 'Electronic', score: 0.3 });
    expect(genreRows(null)).toEqual([]);
  });
});

describe('applySong', () => {
  const display = {
    headline: { key: 'k', title: 'Electronic', subtitle: 'House · Techno', color: '#00c8ff' },
    japanese: null, isJapanese: false, glow: [{ id: 'electronic', color: '#00c8ff', weight: 4 }, { id: 'jazz', color: '#3b63ff', weight: 2 }],
  };

  test('leaves the display alone without an identified genre', () => {
    expect(applySong(display, null)).toBe(display);
    expect(applySong(display, { genre: null })).toBe(display);
    expect(applySong(null, { genre: { label: 'J-Pop' } })).toBeNull();
  });

  test('uses the song genre for the title, colour, glow and Japanese verdict', () => {
    const out = applySong(display, { genre: { label: 'J-Pop', family: { id: 'pop', color: '#ff5fa2' }, isJapanese: true } });
    expect(out.headline).toEqual({ key: 'k', title: 'J-Pop', subtitle: 'House · Techno', color: '#ff5fa2' });
    expect(out.japanese).toMatchObject({ japanese: 1, top: { label: 'J-Pop' }, source: 'Song ID' });
    expect(out.isJapanese).toBe(true);
    expect(out.glow).toEqual([{ id: 'pop', color: '#ff5fa2', weight: 1 }]);
  });

  test('keeps the models\' verdicts for non-Japanese songs without a family', () => {
    const out = applySong(display, { genre: { label: 'Spoken Word', family: null, isJapanese: false } });
    expect(out.headline.color).toBe('#00c8ff');
    expect(out.japanese).toBeNull();
    expect(out.glow).toBe(display.glow);
  });
});

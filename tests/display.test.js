import { describe, expect, test } from 'vitest';
import { summarize } from '../src/genre/scoring.js';
import { summarizeMaest } from '../src/maest/styles.js';
import { applySong, auraFamilies, fuseJapanese, genreRows, headlineCandidate } from '../src/ui/display.js';

const session = { status: 'listening', source: 'microphone' };
const ast = summarize({ Music: 0.9, 'Electronic music': 0.3, Techno: 0.2, 'Pop music': 0.1 });
const deep = summarizeMaest({ 'Electronic---Techno': 0.6, 'Electronic---Minimal': 0.3, 'Pop---J-pop': 0.25 });
const clap = { japanese: 0.3, top: { id: 'anime', label: 'Anime song' }, ranked: [] };

describe('fuseJapanese', () => {
  test('returns null when no model has spoken', () => {
    expect(fuseJapanese(null, null)).toBeNull();
    expect(fuseJapanese(null, summarizeMaest({ 'Rock---Punk': 0.5 }))).toBeNull();
  });

  test('takes the stronger of CLAP and scaled MAEST, with that model\'s label', () => {
    const fused = fuseJapanese(clap, deep);
    expect(fused.japanese).toBeCloseTo(0.625);
    expect(fused).toMatchObject({ source: 'MAEST', top: { label: 'J-pop' } });
    expect(fuseJapanese({ ...clap, japanese: 0.9 }, deep)).toMatchObject({ source: 'CLAP', top: { label: 'Anime song' } });
    expect(fuseJapanese(clap, null)).toMatchObject({ japanese: 0.3, source: 'CLAP' });
  });
});

describe('headlineCandidate', () => {
  test('uses the plain states before music is clear', () => {
    expect(headlineCandidate({ summary: null, session })).toMatchObject({ key: 'state:listening', title: 'Listening…' });
    expect(headlineCandidate({ summary: summarize({ Music: 0.1 }), session })).toMatchObject({ key: 'state:no-music', title: 'No music yet' });
  });

  test('uses AST until MAEST is confident, then MAEST', () => {
    expect(headlineCandidate({ summary: ast, session, deep: null })).toMatchObject({ title: 'Electronic', subtitle: 'Electronic · Techno' });
    const weak = summarizeMaest({ 'Rock---Punk': 0.1 });
    expect(headlineCandidate({ summary: ast, session, deep: weak }).key).toMatch(/^ast:/);
    expect(headlineCandidate({ summary: ast, session, deep })).toMatchObject({ title: 'Electronic', subtitle: 'Techno · Minimal' });
  });

  test('adds the Japanese style when it is switched on', () => {
    const japanese = fuseJapanese(clap, deep);
    const h = headlineCandidate({ summary: ast, session, deep, japanese, isJapanese: true });
    expect(h.subtitle).toBe('Japanese · J-pop · Techno · Minimal'); // J-pop is not repeated from the style list
    expect(h.key).toContain('Japanese · J-pop');
    const astOnly = headlineCandidate({ summary: ast, session, deep: null, japanese: { top: { label: 'Enka' } }, isJapanese: true });
    expect(astOnly.subtitle.startsWith('Japanese · Enka')).toBe(true);
  });
});

describe('"Hard to tell" only when nothing is known', () => {
  const unclear = summarize({ Music: 0.9, Techno: 0.02, 'House music': 0.015 });

  test('the quick model guess is shown, marked as not certain', () => {
    expect(unclear.state).toBe('unclear');
    expect(headlineCandidate({ summary: unclear, session, deep: null })).toMatchObject({ title: 'Electronic', subtitle: 'Not certain yet · Techno · House' });
  });

  test('a confident MAEST result wins over the quick model doubt', () => {
    expect(headlineCandidate({ summary: unclear, session, deep })).toMatchObject({ title: 'Electronic', subtitle: 'Techno · Minimal' });
  });

  test('"Hard to tell" and "No music yet" remain when nothing is known', () => {
    expect(headlineCandidate({ summary: summarize({ Music: 0.9 }), session, deep: null }).title).toBe('Hard to tell');
    expect(headlineCandidate({ summary: summarize({ Music: 0.1, Techno: 0.5 }), session, deep }).title).toBe('No music yet');
  });

  test('an identified song replaces a plain state line with its title and artist', () => {
    const plain = { headline: { key: 'state:unclear', title: 'Hard to tell', subtitle: 'It’s music, but no genre stands out yet.', color: null }, aura: [] };
    const out = applySong(plain, { song: { title: 'Plastic Love', artist: 'Mariya Takeuchi' }, genre: { label: 'J-Pop', family: { id: 'pop', color: '#ff5fa2' }, isJapanese: true } });
    expect(out.headline).toMatchObject({ title: 'J-Pop', subtitle: 'Plastic Love · Mariya Takeuchi' });
  });
});

describe('headline order', () => {
  test('follows the steady list order and puts unknown labels last', () => {
    const order = ['Electronic---Minimal', 'Electronic---Techno'];
    expect(headlineCandidate({ summary: ast, session, deep, order }).subtitle).toBe('Minimal · Techno');
    const astOrdered = headlineCandidate({ summary: ast, session, deep: null, order: ['Techno', 'Electronic music'] });
    expect(astOrdered.subtitle).toBe('Techno · Electronic');
    expect(astOrdered.key).toBe('ast:electronic|Techno · Electronic');
  });
});

describe('genreRows and auraFamilies', () => {
  test('list MAEST styles when available, AST genres otherwise', () => {
    expect(genreRows(ast, null)[0]).toMatchObject({ name: 'Electronic', group: 'Electronic' });
    expect(genreRows(ast, deep)[0]).toMatchObject({ name: 'Techno', group: 'Electronic', score: 0.6 });
    expect(genreRows(null, null)).toEqual([]);
  });

  test('aura uses MAEST genre families when available', () => {
    expect(auraFamilies(ast, null)).toBe(ast.families);
    const fams = auraFamilies(ast, deep);
    expect(fams.map((f) => f.id)).toEqual(['electronic', 'pop']);
    expect(fams[0].score).toBe(0.6);
  });
});

describe('applySong', () => {
  const display = {
    headline: { key: 'k', title: 'Electronic', subtitle: 'House · Techno', color: '#00c8ff' },
    japanese: null, isJapanese: false, aura: [{ id: 'electronic', color: '#00c8ff', score: 0.6 }],
  };

  test('leaves the display alone without an identified genre', () => {
    expect(applySong(display, null)).toBe(display);
    expect(applySong(display, { genre: null })).toBe(display);
    expect(applySong(null, { genre: { label: 'J-Pop' } })).toBeNull();
  });

  test('uses the song genre for the title, colour, aura and Japanese verdict', () => {
    const out = applySong(display, { genre: { label: 'J-Pop', family: { id: 'pop', color: '#ff5fa2' }, isJapanese: true } });
    expect(out.headline).toEqual({ key: 'k', title: 'J-Pop', subtitle: 'House · Techno', color: '#ff5fa2' });
    expect(out.japanese).toMatchObject({ japanese: 1, top: { label: 'J-Pop' }, source: 'Song ID' });
    expect(out.isJapanese).toBe(true);
    expect(out.aura.map((f) => f.id)).toEqual(['pop', 'electronic']);
  });

  test('keeps the models\' verdicts for non-Japanese songs without a family', () => {
    const out = applySong(display, { genre: { label: 'Spoken Word', family: null, isJapanese: false } });
    expect(out.headline.color).toBe('#00c8ff');
    expect(out.japanese).toBeNull();
    expect(out.aura).toBe(display.aura);
  });
});

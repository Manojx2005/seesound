// Combines the three models into what the screen shows:
// - AST (AudioSet): fast, decides "is it music?" and gives a first genre
// - MAEST (Discogs): slower and music-specific, 400 styles; preferred once it has a result
// - CLAP: Japanese-style descriptions
import { displayName, familyOf } from '../genre/taxonomy.js';
import { headline } from './copy.js';
import { t } from './i18n/index.js';
import { genreName } from './i18n/terms.js';

export const MAEST_MIN_TOP = 0.15; // trust MAEST's genre once its top style reaches this
export const MAEST_JP_SCALE = 2.5; // MAEST style scores run low; J-pop at 0.2 ≈ strong evidence (0.5)
export const HEADLINE_STYLES = 2; // third place is usually a near-tie, so the headline shows the top two (the list shows more)

/**
 * Japanese verdict from CLAP (japaneseSummary) and MAEST (J-pop, City Pop, Kayōkyoku).
 * Returns { japanese, top: { label } | null, ranked, source } or null when neither model has spoken.
 */
export function fuseJapanese(clap, deep) {
  const maestScore = deep?.japanese ? Math.min(1, deep.japanese.score * MAEST_JP_SCALE) : 0;
  const clapScore = clap?.japanese ?? 0;
  if (!clap && !deep?.japanese) return null;
  const useMaest = maestScore > clapScore;
  return {
    japanese: Math.max(clapScore, maestScore),
    top: useMaest ? { id: 'maest', label: deep.japanese.label } : clap?.top ?? null,
    ranked: clap?.ranked ?? [],
    source: useMaest ? 'MAEST' : 'CLAP',
  };
}

const useDeep = (deep) => Boolean(deep?.isMusic && deep.top && deep.top.score >= MAEST_MIN_TOP);

/** Items in the steady on-screen order (labels not in order go last, by score). */
function inOrder(items, order) {
  if (!order?.length) return items;
  const rank = (item) => { const i = order.indexOf(item.label); return i === -1 ? order.length : i; };
  return [...items].sort((a, b) => rank(a) - rank(b) || b.score - a.score);
}

/**
 * The headline the models currently suggest: { key, title, subtitle, color }.
 * order: the genre list's steady label order, so the subtitle doesn't reshuffle on tiny score changes.
 * The key is the whole visible text, so any change has to persist before it is shown.
 */
export function headlineCandidate({ summary, session, deep, japanese, isJapanese, order = null }) {
  // MAEST hearing music with a confident genre beats the quick model's doubts.
  const deepKnows = useDeep(deep);
  if (!summary || summary.state === 'no-music' || (summary.state === 'unclear' && !deepKnows && !summary.topGenre)) {
    const plain = headline(summary, session);
    return { key: `state:${summary?.state ?? session.status}`, ...plain };
  }
  const prefix = isJapanese && japanese?.top ? [t('head.japanese', { style: japanese.top.label })] : [];
  if (deepKnows) {
    const lead = deep.genres[0];
    const styles = inOrder(deep.styles, order).map((s) => s.style).filter((style) => !(prefix.length && style === japanese.top.label));
    const subtitle = [...prefix, ...styles.slice(0, HEADLINE_STYLES)].join(' · ');
    return { key: `maest:${lead.genre}|${subtitle}`, title: genreName(lead.genre), subtitle, color: lead.family?.color ?? null };
  }
  // The quick model's best guess. When it is below its confidence line, say so instead of hiding it.
  const hedge = summary.state === 'unclear' ? [t('head.notCertain')] : [];
  const names = inOrder(summary.genres, order).slice(0, HEADLINE_STYLES).map((g) => displayName(g.label));
  const subtitle = [...hedge, ...prefix, ...names].join(' · ');
  return { key: `ast:${summary.topFamily.id}|${subtitle}`, title: genreName(summary.topFamily.name), subtitle, color: summary.topFamily.color };
}

/** Rows for the genre list: MAEST styles when available, otherwise AST genres. */
export function genreRows(summary, deep) {
  if (useDeep(deep)) {
    return deep.styles.map((s) => ({ label: s.label, name: s.style, group: genreName(s.genre), color: s.family?.color ?? '#a39fae', score: s.score }));
  }
  return (summary?.genres ?? []).map((g) => {
    const family = familyOf(g.label);
    return { label: g.label, name: displayName(g.label), group: genreName(family.name), color: family.color, score: g.score };
  });
}

/** Colour-family scores for the aura: MAEST genres when available, otherwise AST families. */
export function auraFamilies(summary, deep) {
  if (!useDeep(deep)) return summary?.families;
  const best = new Map();
  for (const g of deep.genres) {
    if (g.family && !best.has(g.family.id)) best.set(g.family.id, { ...g.family, score: g.score });
  }
  return [...best.values()];
}

/**
 * Once a song is identified, its store genre (e.g. "J-Pop") becomes the headline
 * title and colour, and decides the Japanese verdict. The models' styles stay as the subtitle.
 * match: { song, genre: { label, family, isJapanese } | null } from useSongId.
 */
export function applySong(display, match) {
  if (!display || !match?.genre) return display;
  const { label, family, isJapanese } = match.genre;
  // A plain state line ("No music yet", "Hard to tell") makes no sense under a known song's genre.
  const isPlainState = display.headline.key?.startsWith('state:');
  const subtitle = isPlainState ? [match.song.title, match.song.artist].filter(Boolean).join(' · ') : display.headline.subtitle;
  const headline = { ...display.headline, title: label, subtitle, color: family?.color ?? display.headline.color };
  const japanese = isJapanese
    ? { japanese: 1, top: { id: 'song', label }, ranked: [], source: 'Song ID' }
    : display.japanese;
  const aura = family ? [{ ...family, score: 1 }, ...(display.aura ?? []).filter((f) => f.id !== family.id)] : display.aura;
  return { ...display, headline, japanese, isJapanese: isJapanese || display.isJapanese, aura };
}

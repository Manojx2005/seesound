// Combines the models into what the screen shows:
// - AST (AudioSet): decides "is it music?" and gives the genre
// - CLAP: Japanese-style descriptions
import { displayName, familyOf } from '../genre/taxonomy.js';
import { headline } from './copy.js';
import { t } from './i18n/index.js';
import { genreName } from './i18n/terms.js';

export const HEADLINE_STYLES = 2; // third place is usually a near-tie, so the headline shows the top two (the list shows more)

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
export function headlineCandidate({ summary, session, japanese, isJapanese, order = null }) {
  if (!summary || summary.state === 'no-music' || (summary.state === 'unclear' && !summary.topGenre)) {
    const plain = headline(summary, session);
    return { key: `state:${summary?.state ?? session.status}`, ...plain };
  }
  const prefix = isJapanese && japanese?.top ? [t('head.japanese', { style: japanese.top.label })] : [];
  // The model's best guess. When it is below its confidence line, say so instead of hiding it.
  const hedge = summary.state === 'unclear' ? [t('head.notCertain')] : [];
  const names = inOrder(summary.genres, order).slice(0, HEADLINE_STYLES).map((g) => displayName(g.label));
  const subtitle = [...hedge, ...prefix, ...names].join(' · ');
  return { key: `ast:${summary.topFamily.id}|${subtitle}`, title: genreName(summary.topFamily.name), subtitle, color: summary.topFamily.color };
}

/** Rows for the genre list. */
export function genreRows(summary) {
  return (summary?.genres ?? []).map((g) => {
    const family = familyOf(g.label);
    return { label: g.label, name: displayName(g.label), group: genreName(family.name), color: family.color, score: g.score };
  });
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
  const glow = family ? [{ id: family.id, color: family.color, weight: 1 }] : display.glow; // its style is known: one colour
  return { ...display, headline, japanese, isJapanese: isJapanese || display.isJapanese, glow };
}

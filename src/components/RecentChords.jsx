import { chordStyle } from '../harmony/ink.js';
import { harmonyColor } from '../harmony/colors.js';
import { shortName } from '../harmony/theory.js';
import { t, useLang } from '../ui/i18n/index.js';

export const CHORDS_SHOWN = 10;
const SHORTEST_S = 1;
const LONGEST_S = 6; // one long-held chord must not squeeze the others away

/** The last chords with how long each lasted, in whole seconds between SHORTEST_S and LONGEST_S. */
export function chordBlocks(changes, now) {
  const last = changes.length - 1;
  return changes.map((change, i) => {
    const seconds = (i < last ? changes[i + 1].time : Math.max(now, change.time)) - change.time;
    return { ...change, length: Math.min(LONGEST_S, Math.max(SHORTEST_S, Math.round(seconds))) };
  }).slice(-CHORDS_SHOWN);
}

/** The chords just heard, as blocks of colour: newest on the right, wider when they lasted longer. */
export function RecentChords({ harmony }) {
  useLang();
  const blocks = chordBlocks(harmony.changes, harmony.beats.at(-1)?.time ?? 0);
  const options = harmony.key ? { key: harmony.key } : null;
  return (
    <section className="recent-chords" aria-label={t('summary.chords')}>
      <ol className="chord-blocks">
        {blocks.length === 0 && <li className="is-empty">{t('chords.empty')}</li>}
        {blocks.map((block) => (
          <li key={block.id} style={{ ...chordStyle(harmonyColor(block.root, block.quality)), flexGrow: block.length }}>{shortName(block, options)}</li>
        ))}
      </ol>
    </section>
  );
}

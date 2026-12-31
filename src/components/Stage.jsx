import { useMemorySaver } from '../hooks/memorySaver.js';
import { Artwork } from '../ui/Artwork.jsx';
import { headline } from '../ui/copy.js';
import { Icon } from '../ui/icons.jsx';
import { t, useLang } from '../ui/i18n/index.js';
import { useSteadySummary } from './inspector/useSteadySummary.js';

const ART_SIZE = 64;
const NO_ART = <span className="song-art is-empty" style={{ width: ART_SIZE, height: ART_SIZE }} aria-hidden="true" />; // the title beside it stays put

/** "Bright and upbeat", from the steady summary; empty until something is known. */
function characterText({ tempo, feel }) {
  return tempo || feel ? t('stage.character', { pace: tempo?.pace ?? null, feel }) : '';
}

/** The two lines in the corner: the song's name and artist once it is known, else its style and how it feels. */
function stageLines({ match, shown, session, summary, isSaving }) {
  if (match) return { title: match.song.title, subtitle: match.song.artist };
  const { title, subtitle, color } = shown ?? headline(null, session);
  const isStyleKnown = Boolean(color); // otherwise the subtitle says what is being waited for
  if (isSaving && ['listening', 'silent'].includes(session.status)) return { title, subtitle: characterText(summary) }; // no style will come
  return { title, subtitle: isStyleKnown ? characterText(summary) || subtitle : subtitle };
}

/**
 * What the music is, in one corner of the stage. shown: the steady headline from the listener, or null before the
 * first result. onMore opens the full lists of styles and instruments.
 */
export function Stage({ session, shown, store, match = null, onMore = null }) {
  useLang();
  const summary = useSteadySummary(store);
  const { title, subtitle } = stageLines({ match, shown, session, summary, isSaving: useMemorySaver() });
  const artwork = match?.song.artwork;
  return (
    <div className="stage">
      {artwork && <Artwork className="song-art" src={artwork} size={ART_SIZE} fallback={NO_ART} />}
      <div>
        <h1 id="family">{onMore ? <button type="button" className="stage-more" onClick={onMore}><span>{title}</span><Icon name="chevron" size={18} /></button> : title}</h1>
        <p>{subtitle}</p>
      </div>
    </div>
  );
}

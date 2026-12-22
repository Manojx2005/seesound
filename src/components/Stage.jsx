import { headline } from '../ui/copy.js';
import { Icon } from '../ui/icons.jsx';
import { t, useLang } from '../ui/i18n/index.js';
import { useSteadySummary } from './inspector/useSteadySummary.js';

const ART_SIZE = 64;

/** "Bright and upbeat", from the steady summary; empty until something is known. */
function characterText({ tempo, feel }) {
  return tempo || feel ? t('stage.character', { pace: tempo?.pace ?? null, feel }) : '';
}

/** The two lines in the corner: the song's name and artist once it is known, else its style and how it feels. */
function stageLines({ match, shown, session, summary }) {
  if (match) return { title: match.song.title, subtitle: match.song.artist };
  const { title, subtitle, color } = shown ?? headline(null, session);
  const isStyleKnown = Boolean(color); // otherwise the subtitle says what is being waited for
  return { title, subtitle: isStyleKnown ? characterText(summary) || subtitle : subtitle };
}

/**
 * What the music is, in one corner of the stage. shown: the steady headline from the listener, or null before the
 * first result. onMore opens the full lists of styles and instruments.
 */
export function Stage({ session, shown, store, match = null, onMore = null }) {
  useLang();
  const summary = useSteadySummary(store);
  const { title, subtitle } = stageLines({ match, shown, session, summary });
  const artwork = match?.song.artwork;
  return (
    <div className="stage">
      {artwork && <img className="song-art" src={artwork} alt="" width={ART_SIZE} height={ART_SIZE} />}
      <div>
        <h1 id="family">{onMore ? <button type="button" className="stage-more" onClick={onMore}><span>{title}</span><Icon name="chevron" size={18} /></button> : title}</h1>
        <p>{subtitle}</p>
      </div>
    </div>
  );
}

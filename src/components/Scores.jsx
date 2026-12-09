import { levelReadout } from '../ui/copy.js';
import { t, useLang } from '../ui/i18n/index.js';

const TOP_GENRES_SHOWN = 6;
const clamp01 = (value) => Math.min(1, Math.max(0, value));
const percent = (value) => `${Math.round(value * 100)}%`;

function Bar({ value, className = '' }) {
  return (
    <div className="track">
      <div className={`fill ${className}`} style={{ transform: `scaleX(${clamp01(value)})` }} />
    </div>
  );
}

export function Meters({ level, gainDb, isBoosted = false, music }) {
  useLang();
  const input = levelReadout(level, gainDb, isBoosted);
  return (
    <div className="meters">
      <div className="meter">
        <span>{t('meter.input')}</span>
        <Bar value={input.fraction} />
        <b>{input.text}</b>
      </div>
      <p className="meter-hint" role="status">{input.hint ?? ''}</p>
      <div className="meter">
        <span>{t('meter.music')}</span>
        <Bar value={music ?? 0} className="music" />
        <b>{music === undefined ? '–' : percent(music)}</b>
      </div>
    </div>
  );
}

/** rows: [{ label, name, group, color, score }]; isDetailed = rows come from MAEST's 400 styles. */
export function GenreList({ rows, isDetailed = false }) {
  useLang();
  return (
    <>
      <h2 className="list-title">{isDetailed ? t('genres.titleStyles') : t('genres.title')}</h2>
      <ol className="genres">
        {!rows && <li className="empty">{t('genres.empty')}</li>}
        {rows?.slice(0, TOP_GENRES_SHOWN).map(({ label, name, group, color, score }) => (
          <li key={label} className="genre" style={{ '--c': color }}>
            <span className="genre-name"><i />{name}<small>{group}</small></span>
            <b>{percent(score)}</b>
            <Bar value={score} />
          </li>
        ))}
      </ol>
    </>
  );
}

/** One line about the detailed-style model (MAEST) while it downloads or if it fails. */
export function DeepNote({ status }) {
  useLang();
  if (status.status === 'ready') return null;
  let text = t('deep.pending');
  if (status.status === 'loading') {
    text = status.total > 1e6
      ? t('deep.loadingMb', { loaded: (status.loaded / 1e6).toFixed(0), total: (status.total / 1e6).toFixed(0) })
      : t('deep.loading');
  }
  if (status.status === 'error') text = t('deep.error');
  return <p className="empty-note deep-note">{text}</p>;
}

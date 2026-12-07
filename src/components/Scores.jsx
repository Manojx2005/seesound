import { levelReadout } from '../ui/copy.js';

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
  const input = levelReadout(level, gainDb, isBoosted);
  return (
    <div className="meters">
      <div className="meter">
        <span>Input level</span>
        <Bar value={input.fraction} />
        <b>{input.text}</b>
      </div>
      <p className="meter-hint" role="status">{input.hint ?? ''}</p>
      <div className="meter">
        <span>Is it music?</span>
        <Bar value={music ?? 0} className="music" />
        <b>{music === undefined ? '–' : percent(music)}</b>
      </div>
    </div>
  );
}

/** rows: [{ label, name, group, color, score }]; isDetailed = rows come from MAEST's 400 styles. */
export function GenreList({ rows, isDetailed = false }) {
  return (
    <>
      <h2 className="list-title">{isDetailed ? 'Styles heard' : 'Genres heard'}</h2>
      <ol className="genres">
        {!rows && <li className="empty">Scores appear about 2 seconds after the music starts.</li>}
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
  if (status.status === 'ready') return null;
  let text = 'Detailed styles (MAEST, 400 styles) load after the main model.';
  if (status.status === 'loading') {
    text = status.total > 1e6
      ? `Loading detailed styles (MAEST)… ${(status.loaded / 1e6).toFixed(0)} of ${(status.total / 1e6).toFixed(0)} MB`
      : 'Loading detailed styles (MAEST)…';
  }
  if (status.status === 'error') text = 'Detailed styles couldn’t load. The quick genre model still works.';
  return <p className="empty-note deep-note">{text}</p>;
}

import { displayName, familyOf } from '../genre/taxonomy.js';

const TOP_GENRES_SHOWN = 6;
const LEVEL_GAIN = 4; // mic RMS is usually small; scale it so the meter moves
const clamp01 = (value) => Math.min(1, Math.max(0, value));
const percent = (value) => `${Math.round(value * 100)}%`;

function Bar({ value, className = '' }) {
  return (
    <div className="track">
      <div className={`fill ${className}`} style={{ transform: `scaleX(${clamp01(value)})` }} />
    </div>
  );
}

export function Meters({ level, music }) {
  return (
    <div className="meters">
      <div className="meter">
        <span>Input level</span>
        <Bar value={level * LEVEL_GAIN} />
      </div>
      <div className="meter">
        <span>Is it music?</span>
        <Bar value={music ?? 0} className="music" />
        <b>{music === undefined ? '–' : percent(music)}</b>
      </div>
    </div>
  );
}

export function GenreList({ genres }) {
  return (
    <>
      <h2 className="list-title">Genres heard</h2>
      <ol className="genres">
        {!genres && <li className="empty">Scores appear after about 3 seconds of audio.</li>}
        {genres?.slice(0, TOP_GENRES_SHOWN).map(({ label, score }) => {
          const family = familyOf(label);
          return (
            <li key={label} className="genre" style={{ '--c': family.color }}>
              <span className="genre-name"><i />{displayName(label)}<small>{family.name}</small></span>
              <b>{percent(score)}</b>
              <Bar value={score} />
            </li>
          );
        })}
      </ol>
    </>
  );
}

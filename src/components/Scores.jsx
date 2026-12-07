import { displayName, familyOf } from '../genre/taxonomy.js';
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

export function Meters({ level, gainDb, music }) {
  const input = levelReadout(level, gainDb);
  return (
    <div className="meters">
      <div className="meter">
        <span>Input level</span>
        <Bar value={input.fraction} />
        <b>{input.text}</b>
      </div>
      {input.hint && <p className="meter-hint" role="status">{input.hint}</p>}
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

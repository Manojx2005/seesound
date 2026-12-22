import { useId } from 'react';
import { Icon } from './icons.jsx';

const clamp01 = (value) => Math.min(1, Math.max(0, value));
export const percent = (value) => `${Math.round(value * 100)}%`;

export function Bar({ value }) {
  return <span className="bar" aria-hidden="true"><span style={{ transform: `scaleX(${clamp01(value)})` }} /></span>;
}

/**
 * What is heard, strongest first, each with a bar. Always at least `slots` rows tall, so results coming and going
 * never move the page. The note takes the first row while there is nothing to list.
 * rows: [{ id, label, detail?, score (0–1), text? }]; more: { label, onClick, isOpen?, isIdle? }; an idle button keeps its place but is not shown.
 */
export function BarList({ title, aside = null, rows, slots = 3, note = '', more = null }) {
  const id = useId();
  const empty = Array.from({ length: Math.max(0, slots - rows.length) }, (_, i) => i);
  return (
    <section className="bar-list" aria-labelledby={id}>
      <header><h2 id={id}>{title}</h2>{aside && <span>{aside}</span>}</header>
      <ol>
        {rows.map((row) => (
          <li key={row.id}>
            <span className="bar-label">{row.label}{row.detail && <small>{row.detail}</small>}</span>
            <b>{row.text ?? percent(row.score)}</b>
            <Bar value={row.score} />
          </li>
        ))}
        {empty.map((i) => {
          const isNote = i === 0 && rows.length === 0 && note;
          return <li key={'empty-' + i} className="is-empty" aria-hidden={isNote ? undefined : 'true'}>{isNote ? note : ''}</li>;
        })}
      </ol>
      {more && (
        <button type="button" className={`text-button${more.isIdle ? ' is-idle' : ''}`} aria-expanded={more.isOpen} onClick={more.onClick}>
          {more.label}<Icon name="chevron" size={16} />
        </button>
      )}
    </section>
  );
}

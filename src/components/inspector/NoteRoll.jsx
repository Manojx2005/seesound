import { useRef, useState, useSyncExternalStore } from 'react';
import { useInView } from './ParamRow.jsx';
import { t, useLang } from '../../ui/i18n/index.js';

const EMPTY = [];
const getEmpty = () => EMPTY;
const ignore = () => () => {};
const MODES = ['both', 'letter', 'fixedDo', 'fixedDoLatin', 'movableDo'];
const HISTORY_MS = 10000;
const WIDE_ENOUGH_FOR_LABEL = 7; // % of the 10 s track; narrower bars rely on the lane name at the left
const relative = (timestamp, end) => Math.max(0, Math.min(100, 100 + (timestamp - end) / (HISTORY_MS / 100)));

function nameOf(note, mode) {
  if (mode === 'both') return note.name.letter + ' / ' + note.name.fixedDo;
  return note.name[mode] ?? note.name.letter;
}

/** The notes sounding at the newest moment, large enough to read from across the room; a fixed-height line. */
function SoundingNow({ notes, mode }) {
  const names = [...new Set(notes.map((note) => nameOf(note, mode)))];
  return <div className="lens-notes-now" aria-live="off">
    <span className="lens-notes-now-label">{t('notes.now')}</span>
    {names.length
      ? <ul>{names.map((name) => <li key={name}>{name}</li>)}</ul>
      : <span className="lens-notes-now-none">{t('notes.nowNone')}</span>}
  </div>;
}

function plottedNotes(snapshot, end) {
  const notes = snapshot?.noteHistory ?? snapshot?.frame.notes ?? EMPTY;
  return notes.filter(({ t0, t1 }) => t0 <= end && (t1 === null || t1 > end - HISTORY_MS));
}

export function NoteRoll({ store, frozen }) {
  useLang();
  const [mode, setMode] = useState('both');
  const ref = useRef(null);
  const shown = useInView(ref);
  const live = useSyncExternalStore(shown && !frozen ? store.subscribe : ignore, shown && !frozen ? store.snapshot : getEmpty);
  const snapshot = (frozen ?? (shown ? live : store.snapshot())).at(-1);
  const end = snapshot?.frame.t ?? 0;
  const notes = plottedNotes(snapshot, end);
  const lanes = [...new Set(notes.map(({ midi }) => midi))].sort((a, b) => b - a);
  const timelineNotes = notes.slice(-100);
  const source = snapshot?.noteSource;
  const sources = { 'basic-pitch': 'notes.basicPitch', spectral: 'notes.spectral', transkun: 'notes.transkun' };
  const title = t(sources[source] ?? 'notes.waiting');
  const sounding = notes.filter((note) => note.t1 === null);
  return <section className="lens-note-roll" aria-label={t('notes.roll')} ref={ref}>
    <div className="lens-roll-controls">
      <span>{title}</span>
      <label>{t('notes.labels')} <select className="select" value={mode} onChange={(event) => setMode(event.target.value)}>
        {MODES.map((id) => <option key={id} value={id}>{t('notes.' + id)}</option>)}
      </select></label>
    </div>
    <SoundingNow notes={sounding} mode={mode} />
    {lanes.length > 0 ? (
      <div className="lens-roll-chart" role="img" aria-label={t('notes.rollAria', { names: timelineNotes.map((note) => nameOf(note, mode)).join(', ') })}>
        {lanes.map((midi) => {
          const laneNotes = timelineNotes.filter((note) => note.midi === midi);
          const isSounding = sounding.some((note) => note.midi === midi);
          return <div key={midi} className="lens-roll-lane" data-active={isSounding}>
            {/* The name sits beside the lane, like a piano roll's keyboard, so it stays readable for short notes. */}
            <span className="lens-roll-key" aria-hidden="true">{laneNotes[0] ? nameOf(laneNotes[0], mode) : midi}</span>
            <div className="lens-roll-track">
              {laneNotes.map((note) => {
                const left = relative(note.t0, end);
                const width = Math.max(.6, relative(note.t1 ?? end, end) - left);
                const label = nameOf(note, mode);
                return <span key={note.id} className="lens-roll-note" data-active={note.t1 === null}
                  data-wide={width >= WIDE_ENOUGH_FOR_LABEL} style={{ left: left + '%', width: width + '%' }}
                  aria-hidden="true" title={label}>{label}</span>;
              })}
            </div>
          </div>;
        })}
      </div>
    ) : <p className="lens-roll-empty">{t('notes.empty')}</p>}
    <div className="lens-roll-axis" aria-hidden="true"><span>{t('notes.axis10')}</span><span>{t('notes.axis5')}</span><span>{frozen ? t('notes.marked') : t('notes.latest')}</span></div>
  </section>;
}

import { useRef, useState, useSyncExternalStore } from 'react';
import { useInView } from './ParamRow.jsx';

const EMPTY = [];
const getEmpty = () => EMPTY;
const ignore = () => () => {};
const MODES = { both: 'Letters + ドレミ', letter: 'Letters', fixedDo: 'ドレミ', fixedDoLatin: 'Do Re Mi', movableDo: 'Movable do' };
const HISTORY_MS = 10000;
const relative = (timestamp, end) => Math.max(0, Math.min(100, 100 + (timestamp - end) / (HISTORY_MS / 100)));

function nameOf(note, mode) {
  if (mode === 'both') return note.name.letter + ' / ' + note.name.fixedDo;
  return note.name[mode] ?? note.name.letter;
}

function plottedNotes(snapshot, end) {
  const notes = snapshot?.noteHistory ?? snapshot?.frame.notes ?? EMPTY;
  return notes.filter(({ t0, t1 }) => t0 <= end && (t1 === null || t1 > end - HISTORY_MS));
}

export function NoteRoll({ store, frozen }) {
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
  const title = source === 'basic-pitch' ? 'Basic Pitch' : source === 'spectral' ? 'Spectral estimate' : 'Waiting for note analysis';
  return <section className="lens-note-roll" aria-label="Note roll" ref={ref}>
    <div className="lens-roll-controls">
      <span>{title}</span>
      <label>Note labels <select value={mode} onChange={(event) => setMode(event.target.value)}>
        {Object.entries(MODES).map(([id, label]) => <option key={id} value={id}>{label}</option>)}
      </select></label>
    </div>
    {lanes.length > 0 ? (
      <div className="lens-roll-chart" role="img" aria-label={'Ten-second note roll. ' + timelineNotes.map((note) => nameOf(note, mode)).join(', ')}>
        {lanes.map((midi) => <div key={midi} className="lens-roll-lane">
          {timelineNotes.filter((note) => note.midi === midi).map((note) => {
            const left = relative(note.t0, end);
            const width = Math.max(.4, relative(note.t1 ?? end, end) - left);
            const label = nameOf(note, mode);
            return <span key={note.id} className="lens-roll-note" data-active={note.t1 === null} style={{ left: left + '%', width: width + '%' }}
              aria-hidden="true" title={label}>{label}</span>;
          })}
        </div>)}
      </div>
    ) : <p className="lens-roll-empty">No notes in the last 10 seconds.</p>}
    <div className="lens-roll-axis" aria-hidden="true"><span>−10 s</span><span>−5 s</span><span>{frozen ? 'Marked moment' : 'Latest audio'}</span></div>
  </section>;
}

import { memo, useCallback, useEffect, useRef, useState, useSyncExternalStore } from 'react';
import { createPortal } from 'react-dom';
import { PARAMETERS } from '../../sound/registry.js';
import { REFERENCES } from '../../sound/references.js';
import { ROLES, createReview, recordVerdict } from '../../sound/review.js';
import { ParamRow } from './ParamRow.jsx';
import { NoteRoll } from './NoteRoll.jsx';
import { ChordKeyStrip } from './ChordKeyStrip.jsx';
import { EmotionPanel } from './EmotionPanel.jsx';
import { downloadReview } from './download.js';

const groups = {
  level: 'Loudness', rhythm: 'Rhythm', harmony: 'Harmony', pitch: 'Pitch', timbre: 'Timbre',
  style: 'Style', notes: 'Notes', emotion: 'Emotion', voice: 'Voice', instrument: 'Instruments',
};
const groupRows = Object.entries(groups).map(([id, label]) => [id, label, PARAMETERS.filter((param) => param.section === id)]);
const referenceById = new Map(REFERENCES.map((clip) => [clip.id, clip]));
const decorated = new WeakMap();

function decorateStore(store) {
  return {
    subscribe: store.subscribe,
    snapshot() {
      const history = store.snapshot();
      if (!decorated.has(history)) decorated.set(history, history.map((entry) =>
        ({ ...entry, expected: referenceById.get(entry.clip)?.expected })));
      return decorated.get(history);
    },
  };
}

function ParameterGroup({ id, label, params, ...rowProps }) {
  const [open, setOpen] = useState(true);
  return <details className="lens-group" data-section={id} open={open} onToggle={(event) => setOpen(event.currentTarget.open)}>
    <summary>{label}</summary>
    {open && id === 'harmony' && <ChordKeyStrip store={rowProps.store} frozen={rowProps.frozen} />}
    {open && id === 'notes' && <NoteRoll store={rowProps.store} frozen={rowProps.frozen} />}
    {open && id === 'emotion' && <EmotionPanel store={rowProps.store} frozen={rowProps.frozen} />}
    {open && <ul>{params.map((param) => <ParamRow param={param} key={param.id} {...rowProps} />)}</ul>}
  </details>;
}

function FreezeControls({ store, frozen, onFreeze }) {
  const history = useSyncExternalStore(store.subscribe, store.snapshot);
  const marked = (frozen ?? history).at(-1);
  return <>
    <button type="button" className="lens-button" disabled={!marked} aria-pressed={Boolean(frozen)}
      aria-keyshortcuts="M" onClick={onFreeze}>{frozen ? 'Resume live' : 'Freeze'}</button>
    <span aria-live="polite">{frozen ? 'Marked at ' + marked.elapsed.toFixed(2) + ' s' : marked ? 'Latest reading' : 'Waiting for audio'}</span>
  </>;
}

export const SoundInspector = memo(function SoundInspector({ lens, stopLive, saveReview = downloadReview, inline = false }) {
  const [open, setOpen] = useState(false);
  const [reviewing, setReviewing] = useState(inline);
  const [frozen, setFrozen] = useState(null);
  const [role, setRole] = useState('');
  const [verdicts, setVerdicts] = useState([]);
  const [reference, setReference] = useState(REFERENCES[0].id);
  const [error, setError] = useState('');
  const anchor = useRef(null);
  const closeButton = useRef(null);
  const store = useState(() => decorateStore(lens.store))[0];

  useEffect(() => { if (open) closeButton.current?.focus(); }, [open]);

  const freeze = () => {
    const history = store.snapshot();
    if (history.length) setFrozen((before) => before ? null : history);
  };
  const record = useCallback((entry, history) => {
    setFrozen((before) => before ?? history);
    setVerdicts((before) => recordVerdict(before, entry));
  }, []);

  const play = async () => {
    stopLive();
    setFrozen(null);
    setError('');
    try {
      await lens.playReference(referenceById.get(reference));
    } catch (cause) {
      setError('Could not play reference: ' + cause.message);
    }
  };

  const onKey = (event) => {
    if (event.key === 'Escape' && !inline) { setOpen(false); anchor.current.focus(); }
    if (event.target.closest('input, select, textarea, [contenteditable]') || event.repeat || event.altKey || event.ctrlKey || event.metaKey) return;
    if (event.key.toLowerCase() === 'm' && reviewing && store.snapshot().length) {
      event.preventDefault();
      setFrozen(store.snapshot());
    }
  };

  const inspector = <section className={inline ? 'lens-drawer lens-inline' : 'lens-drawer'}
    id="sound-inspector" aria-label="Sound inspector" onKeyDown={onKey}>
      <div className="lens-toolbar">
        <div className="lens-actions">
          <h2>Sound details</h2>
          {!inline && <button className="lens-button" type="button" ref={closeButton} onClick={() => { setOpen(false); anchor.current.focus(); }}>Close</button>}
        </div>
        <div className="lens-actions">
          <FreezeControls store={store} frozen={frozen} onFreeze={freeze} />
          <button className="lens-button" type="button" aria-pressed={reviewing} onClick={() => setReviewing(!reviewing)}>Review</button>
        </div>
        <div className="lens-actions">
          <label>Reference clip <select value={reference} onChange={(event) => setReference(event.target.value)}>
            {REFERENCES.map((clip) => <option key={clip.id} value={clip.id}>{clip.label}</option>)}
          </select></label>
          <button className="lens-button" type="button" onClick={play}>Play reference</button>
        </div>
        {error && <p role="alert">{error}</p>}
        {reviewing && <>
          <div className="lens-actions">
            {inline && <button className="lens-button" type="button" aria-keyshortcuts="M"
              onClick={() => { const history = store.snapshot(); if (history.length) setFrozen(history); }}>Mark moment</button>}
            <label>Reviewer role <select value={role} onChange={(event) => setRole(event.target.value)}>
              <option value="">Choose a role</option>
              {Object.entries(ROLES).map(([value, name]) => <option key={value} value={value}>{name}</option>)}
            </select></label>
            <button className="lens-button" type="button" disabled={!role || verdicts.length === 0}
              onClick={() => saveReview(createReview(role, verdicts))}>Export review</button>
          </div>
          <p className="lens-review-hint">Press M to mark a moment while the drawer has focus. Keep names and contact details out of review comments.</p>
        </>}
      </div>
      <div className="lens-groups">
        {groupRows.map(([id, label, params]) => <ParameterGroup key={id} id={id} label={label} params={params}
          store={store} frozen={frozen} reviewing={reviewing} verdicts={verdicts} onRecord={record} />)}
      </div>
    </section>;

  if (inline) return inspector;
  return <>
    <button className="btn lens-launch" type="button" ref={anchor} aria-expanded={open} aria-controls="sound-inspector"
      onClick={() => setOpen(!open)}>Sound details</button>
    {open && createPortal(inspector, document.body)}
  </>;
});

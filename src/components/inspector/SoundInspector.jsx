import { memo, useCallback, useEffect, useRef, useState, useSyncExternalStore } from 'react';
import { createPortal } from 'react-dom';
import { PARAMETERS } from '../../sound/registry.js';
import { REFERENCES } from '../../sound/references.js';
import { ROLES, createReview, recordVerdict } from '../../sound/review.js';
import { t, useLang } from '../../ui/i18n/index.js';
import { referenceLabel } from '../../ui/i18n/terms.js';
import { ParamRow } from './ParamRow.jsx';
import { NoteRoll } from './NoteRoll.jsx';
import { ChordKeyStrip } from './ChordKeyStrip.jsx';
import { EmotionPanel } from './EmotionPanel.jsx';
import { downloadReview } from './download.js';

const GROUP_IDS = ['level', 'rhythm', 'harmony', 'pitch', 'timbre', 'style', 'notes', 'emotion', 'voice', 'instrument'];
const groupRows = GROUP_IDS.map((id) => [id, PARAMETERS.filter((param) => param.section === id)]);
const referenceById = new Map(REFERENCES.map((clip) => [clip.id, clip]));
const decorated = new WeakMap();
const groupAnchor = (id) => 'lens-group-' + id;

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

function ParameterGroup({ id, params, ...rowProps }) {
  const [open, setOpen] = useState(true);
  return <details className="lens-group" id={groupAnchor(id)} data-section={id} open={open}
    onToggle={(event) => setOpen(event.currentTarget.open)}>
    <summary>{t('group.' + id)} <span className="lens-group-count">{params.length}</span></summary>
    {open && id === 'harmony' && <ChordKeyStrip store={rowProps.store} frozen={rowProps.frozen} />}
    {open && id === 'notes' && <NoteRoll store={rowProps.store} frozen={rowProps.frozen} />}
    {open && id === 'emotion' && <EmotionPanel store={rowProps.store} frozen={rowProps.frozen} />}
    {open && <ul>{params.map((param) => <ParamRow param={param} key={param.id} {...rowProps} />)}</ul>}
  </details>;
}

/** Jump links to each parameter group; opens a collapsed group before scrolling to it. */
function GroupJump() {
  const jump = (event, id) => {
    const group = document.getElementById(groupAnchor(id));
    if (!group) return;
    event.preventDefault();
    group.open = true;
    group.scrollIntoView({ behavior: 'smooth', block: 'start' });
    group.querySelector('summary')?.focus({ preventScroll: true });
  };
  return <nav className="lens-jump" aria-label={t('lens.jump')}>
    {GROUP_IDS.map((id) => <a key={id} href={'#' + groupAnchor(id)} onClick={(event) => jump(event, id)}>{t('group.' + id)}</a>)}
  </nav>;
}

function FreezeControls({ store, frozen, onFreeze }) {
  const history = useSyncExternalStore(store.subscribe, store.snapshot);
  const marked = (frozen ?? history).at(-1);
  let state = t('lens.waiting');
  if (frozen) state = t('lens.markedAt', { seconds: marked.elapsed.toFixed(2) });
  else if (marked) state = t('lens.latest');
  return <>
    <button type="button" className="lens-button" disabled={!marked} aria-pressed={Boolean(frozen)}
      aria-keyshortcuts="M" onClick={onFreeze}>{frozen ? t('lens.resume') : t('lens.freeze')}</button>
    <span className="lens-freeze-state" data-frozen={Boolean(frozen)} aria-live="polite">{state}</span>
  </>;
}

/**
 * The parameter inspector. inline: rendered in the page (review lab, Sound details tab) instead of a drawer.
 * startReviewing: whether review controls are on at first (defaults to inline).
 */
export const SoundInspector = memo(function SoundInspector({ lens, stopLive, saveReview = downloadReview, inline = false, startReviewing = inline }) {
  useLang();
  const [open, setOpen] = useState(false);
  const [reviewing, setReviewing] = useState(startReviewing);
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
      setError(t('lens.playError', { message: cause.message }));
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
    id="sound-inspector" aria-label={t('lens.region')} onKeyDown={onKey}>
      <div className="lens-toolbar">
        <div className="lens-actions">
          <h2>{t('lens.title')}</h2>
          {!inline && <button className="lens-button" type="button" ref={closeButton} onClick={() => { setOpen(false); anchor.current.focus(); }}>{t('lens.close')}</button>}
        </div>
        <div className="lens-actions">
          <FreezeControls store={store} frozen={frozen} onFreeze={freeze} />
          <button className="lens-button" type="button" aria-pressed={reviewing} onClick={() => setReviewing(!reviewing)}>{t('lens.review')}</button>
        </div>
        <div className="lens-actions">
          <label>{t('lens.referenceClip')} <select value={reference} onChange={(event) => setReference(event.target.value)}>
            {REFERENCES.map((clip) => <option key={clip.id} value={clip.id}>{referenceLabel(clip)}</option>)}
          </select></label>
          <button className="lens-button" type="button" onClick={play}>{t('lens.playReference')}</button>
        </div>
        {error && <p role="alert">{error}</p>}
        {reviewing && <>
          <div className="lens-actions">
            {inline && <button className="lens-button" type="button" aria-keyshortcuts="M"
              onClick={() => { const history = store.snapshot(); if (history.length) setFrozen(history); }}>{t('lens.markMoment')}</button>}
            <label>{t('lens.role')} <select value={role} onChange={(event) => setRole(event.target.value)}>
              <option value="">{t('lens.chooseRole')}</option>
              {Object.keys(ROLES).map((value) => <option key={value} value={value}>{t('role.' + value)}</option>)}
            </select></label>
            <button className="lens-button lens-export" type="button" disabled={!role || verdicts.length === 0}
              onClick={() => saveReview(createReview(role, verdicts))}>{t('lens.export')}</button>
          </div>
          <p className="lens-review-hint">{t('lens.guide')} {t('lens.hint')}</p>
        </>}
        <GroupJump />
      </div>
      <div className="lens-groups">
        {groupRows.map(([id, params]) => <ParameterGroup key={id} id={id} params={params}
          store={store} frozen={frozen} reviewing={reviewing} verdicts={verdicts} onRecord={record} />)}
      </div>
    </section>;

  if (inline) return inspector;
  return <>
    <button className="btn lens-launch" type="button" ref={anchor} aria-expanded={open} aria-controls="sound-inspector"
      onClick={() => setOpen(!open)}>{t('lens.title')}</button>
    {open && createPortal(inspector, document.body)}
  </>;
});

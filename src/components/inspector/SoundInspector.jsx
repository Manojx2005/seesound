import { memo, useCallback, useEffect, useRef, useState, useSyncExternalStore } from 'react';
import { createPortal } from 'react-dom';
import { PARAMETERS, parameterById } from '../../sound/registry.js';
import { REFERENCES } from '../../sound/references.js';
import { ROLES, createReview, recordVerdict } from '../../sound/review.js';
import { t, useLang } from '../../ui/i18n/index.js';
import { referenceLabel } from '../../ui/i18n/terms.js';
import { ParamRow } from './ParamRow.jsx';
import { NoteRoll } from './NoteRoll.jsx';
import { ChordKeyStrip } from './ChordKeyStrip.jsx';
import { EmotionPanel } from './EmotionPanel.jsx';
import { downloadReview } from './download.js';
import { CompactRow, TopReadings } from './OverviewRows.jsx';
import { KEY_READINGS, OVERVIEW_ORDER, RANKED } from './overview.js';

const GROUP_IDS = [
  'level', 'rhythm', 'harmony', 'pitch', 'timbre', 'space', 'structure', 'style', 'notes', 'emotion', 'voice', 'context', 'instrument',
];
const groupRows = GROUP_IDS.map((id) => [id, PARAMETERS.filter((param) => param.section === id)]);
const paramsBySection = new Map(groupRows);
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

/**
 * A group in the Overview: its live panel (chord strip, note roll, emotion plane), a few chosen readings and the
 * detectors most present right now, with a link to the group's full list.
 */
function OverviewGroup({ id, params, store, frozen, onShowAll }) {
  const keyParams = (KEY_READINGS[id] ?? []).map(parameterById).filter(Boolean);
  const ranked = RANKED[id];
  const rankedParams = ranked ? params.filter((param) => param.id.startsWith(ranked.prefix)) : [];
  return <section className="lens-group lens-card" data-section={id} aria-labelledby={'lens-card-' + id}>
    <header className="lens-card-head">
      <h3 id={'lens-card-' + id}>{t('group.' + id)}</h3>
      <button className="lens-more" type="button" onClick={onShowAll}
        aria-label={t('overview.showAllLabel', { group: t('group.' + id), count: params.length })}>
        {t('overview.showAll', { count: params.length })}
      </button>
    </header>
    {id === 'harmony' && <ChordKeyStrip store={store} frozen={frozen} />}
    {id === 'notes' && <NoteRoll store={store} frozen={frozen} />}
    {id === 'emotion' && <EmotionPanel store={store} frozen={frozen} />}
    {keyParams.length > 0 && <ul className="lens-compact-list">
      {keyParams.map((param) => <CompactRow key={param.id} param={param} store={store} frozen={frozen} />)}
    </ul>}
    {ranked && <TopReadings params={rankedParams} slots={ranked.slots} store={store} frozen={frozen} />}
  </section>;
}

/** Overview (a few readings per group) or All parameters (every row, with review tools). */
function ViewSwitch({ view, onChange }) {
  return <div className="lens-view-switch" role="group" aria-label={t('overview.view')}>
    {['overview', 'all'].map((id) => <button key={id} type="button" aria-pressed={view === id}
      onClick={() => onChange(id)}>{t('overview.' + id)}</button>)}
  </div>;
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
    <span className="lens-freeze-state lens-steady" data-frozen={Boolean(frozen)} aria-live="polite">{state}</span>
  </>;
}

const QUALITY_HOLD_MS = 1500;
const QUALITY_CHECKS = [
  ['quality.clipped', (entry) => entry.clipped],
  ['quality.spectral', (entry) => entry.noteSource === 'spectral'],
  ['quality.tempo', ({ frame }) => frame.params['rhythm.tempo']?.raw?.uncertain],
  ['quality.chord', ({ frame }) => frame.params['pitch.classes[12]']?.conf >= .26 && !frame.params['harmony.chord']?.raw],
];

/** Warnings raised in the last QUALITY_HOLD_MS of readings, so one that flips every frame stays steady. */
export function qualityMessages(history) {
  const end = history.at(-1)?.frame.t;
  if (end === undefined) return [];
  const recent = history.filter(({ frame }) => frame.t >= end - QUALITY_HOLD_MS);
  return QUALITY_CHECKS.filter(([, check]) => recent.some((entry) => check(entry))).map(([key]) => key);
}

/** One fixed-height line in the sticky toolbar: warnings coming and going never move the parameters below. */
function ReadingQuality({ store, frozen }) {
  const history = useSyncExternalStore(store.subscribe, store.snapshot);
  const messages = qualityMessages(frozen ?? history);
  const text = messages.map((key) => t(key)).join(' ');
  return <ul className="lens-quality" aria-label={t('quality.label')} title={text || undefined}>
    {messages.map((key) => <li key={key}>{t(key)}</li>)}
  </ul>;
}

/**
 * The parameter inspector. inline: rendered in the page (review lab, Sound details tab) instead of a drawer.
 * startReviewing: whether review controls are on at first (defaults to inline).
 * overview: open on the short Overview instead of every parameter (the Sound details tab does; the lab does not).
 */
export const SoundInspector = memo(function SoundInspector({
  lens, stopLive, saveReview = downloadReview, inline = false, startReviewing = inline, overview = false,
}) {
  useLang();
  const [open, setOpen] = useState(false);
  const [view, setView] = useState(overview && !startReviewing ? 'overview' : 'all');
  const [jumpTo, setJumpTo] = useState(null);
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
  useEffect(() => {
    if (view !== 'all' || !jumpTo) return;
    const group = document.getElementById(groupAnchor(jumpTo));
    group?.scrollIntoView?.({ behavior: 'smooth', block: 'start' });
    group?.querySelector('summary')?.focus({ preventScroll: true });
    setJumpTo(null);
  }, [view, jumpTo]);

  const isAll = view === 'all';
  const showView = (next, group = null) => {
    setView(next);
    setJumpTo(group);
    if (next === 'overview') setReviewing(false); // review works row by row, so it belongs to the full list
  };
  const toggleReview = () => setReviewing(!reviewing);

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
      <div className="lens-toolbar" data-view={view}>
        <div className="lens-actions">
          <h2>{t('lens.title')}</h2>
          <ViewSwitch view={view} onChange={showView} />
          {!inline && <button className="lens-button" type="button" ref={closeButton} onClick={() => { setOpen(false); anchor.current.focus(); }}>{t('lens.close')}</button>}
        </div>
        <div className="lens-actions">
          <FreezeControls store={store} frozen={frozen} onFreeze={freeze} />
          {isAll && <button className="lens-button" type="button" aria-pressed={reviewing} onClick={toggleReview}>{t('lens.review')}</button>}
        </div>
        {isAll && <div className="lens-actions">
          <label>{t('lens.referenceClip')} <select value={reference} onChange={(event) => setReference(event.target.value)}>
            {REFERENCES.map((clip) => <option key={clip.id} value={clip.id}>{referenceLabel(clip)}</option>)}
          </select></label>
          <button className="lens-button" type="button" onClick={play}>{t('lens.playReference')}</button>
        </div>}
        {error && <p role="alert">{error}</p>}
        {isAll && reviewing && <>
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
        {isAll && <GroupJump />}
        <ReadingQuality store={store} frozen={frozen} />
      </div>
      {isAll ? <div className="lens-groups">
        {groupRows.map(([id, params]) => <ParameterGroup key={id} id={id} params={params}
          store={store} frozen={frozen} reviewing={reviewing} verdicts={verdicts} onRecord={record} />)}
      </div> : <div className="lens-groups lens-overview">
        {OVERVIEW_ORDER.map((id) => <OverviewGroup key={id} id={id} params={paramsBySection.get(id)}
          store={store} frozen={frozen} onShowAll={() => showView('all', id)} />)}
      </div>}
    </section>;

  if (inline) return inspector;
  return <>
    <button className="btn lens-launch" type="button" ref={anchor} aria-expanded={open} aria-controls="sound-inspector"
      onClick={() => setOpen(!open)}>{t('lens.title')}</button>
    {open && createPortal(inspector, document.body)}
  </>;
});

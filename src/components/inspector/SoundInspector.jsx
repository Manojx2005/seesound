import { memo, useCallback, useEffect, useRef, useState, useSyncExternalStore } from 'react';
import { createPortal } from 'react-dom';
import { REFERENCES } from '../../sound/references.js';
import { ROLES, createReview, recordVerdict } from '../../sound/review.js';
import { t, useLang } from '../../ui/i18n/index.js';
import { referenceLabel } from '../../ui/i18n/terms.js';
import { downloadReview } from './download.js';
import { CloserLook } from './CloserLook.jsx';
import { MomentReview } from './MomentReview.jsx';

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
 * overview: for listeners (the Understand tab): the few plain readings first and no review tools, which live in the lab.
 */
export const SoundInspector = memo(function SoundInspector({
  lens, stopLive, saveReview = downloadReview, inline = false, startReviewing = inline, overview = false, startGroup = null, changes, music, instruments,
}) {
  useLang();
  const [open, setOpen] = useState(false);
  const [isFull, setFull] = useState(!overview);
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

  const isReview = !overview && reviewing;
  const markButton = inline && <button className="lens-button" type="button" aria-keyshortcuts="M"
    onClick={() => { const history = store.snapshot(); if (history.length) setFrozen(history); }}>{t('lens.markMoment')}</button>;
  const reviewActions = isReview && <>
    <label>{t('lens.role')} <select className="select" value={role} onChange={(event) => setRole(event.target.value)}>
      <option value="">{t('lens.chooseRole')}</option>
      {Object.keys(ROLES).map((value) => <option key={value} value={value}>{t('role.' + value)}</option>)}
    </select></label>
    <button className="lens-button lens-export" type="button" disabled={!role || verdicts.length === 0}
      onClick={() => saveReview(createReview(role, verdicts))}>{t('lens.export')}</button>
    {markButton}
  </>;
  const reviewHint = <p className="lens-review-hint">{t('lens.guide')} {t('lens.hint')}</p>;

  const inspector = <section className={inline ? 'lens-drawer lens-inline' : 'lens-drawer'}
    id="sound-inspector" aria-label={t('lens.region')} onKeyDown={onKey}>
      {isReview && inline && <MomentReview store={store} frozen={frozen} verdicts={verdicts} onRecord={record}>
        <h2>{t('moment.done')}</h2>{reviewActions}{reviewHint}
      </MomentReview>}
      {(!overview || isFull || frozen || error) && <div className="lens-toolbar">
        <div className="lens-actions">
          {!overview && <h2>{t('lens.title')}</h2>}
          {(isFull || frozen) && <FreezeControls store={store} frozen={frozen} onFreeze={freeze} />}
          {!overview && <button className="lens-button" type="button" aria-pressed={reviewing} onClick={toggleReview}>{t('lens.review')}</button>}
          {!inline && <button className="lens-button" type="button" ref={closeButton} onClick={() => { setOpen(false); anchor.current.focus(); }}>{t('lens.close')}</button>}
        </div>
        {!overview && <div className="lens-actions">
          <label>{t('lens.referenceClip')} <select className="select" value={reference} onChange={(event) => setReference(event.target.value)}>
            {REFERENCES.map((clip) => <option key={clip.id} value={clip.id}>{referenceLabel(clip)}</option>)}
          </select></label>
          <button className="lens-button" type="button" onClick={play}>{t('lens.playReference')}</button>
          {!inline && reviewActions}
        </div>}
        {error && <p role="alert">{error}</p>}
        {isReview && !inline && reviewHint}
        {!overview && <ReadingQuality store={store} frozen={frozen} />}
      </div>}
      <CloserLook store={store} frozen={frozen} startGroup={startGroup} changes={changes} music={music} instruments={instruments} isFull={isFull}
        onToggleFull={() => setFull(!isFull)} review={{ reviewing: isReview, verdicts, onRecord: record }} />
    </section>;

  if (inline) return inspector;
  return <>
    <button className="pill lens-launch" type="button" ref={anchor} aria-expanded={open} aria-controls="sound-inspector"
      onClick={() => setOpen(!open)}>{t('lens.title')}</button>
    {open && createPortal(inspector, document.body)}
  </>;
});

import { Aura } from '../components/Aura.jsx';
import { BeatPulse, BeatStrip, useBeatFlashSetting } from '../components/Harmony.jsx';
import { LangSwitch } from '../components/nav/AppHeader.jsx';
import { useState } from 'react';
import { harmonyColor } from '../harmony/colors.js';
import { chordRole, shortName } from '../harmony/theory.js';
import { ColorChart } from '../learn/ColorChart.jsx';
import { predictNext } from '../learn/predict.js';
import { ChordBloom, ChordGlow } from '../visual/ChordLight.jsx';
import { useGenreListener } from '../hooks/useGenreListener.js';
import { headline, statusLine } from '../ui/copy.js';
import { t, useLang } from '../ui/i18n/index.js';
import { FACING } from './camera.js';
import { useCamera } from './useCamera.js';

const ACTIVE = new Set(['starting', 'listening', 'silent']);
const LIVE = new Set(['listening', 'silent']);

function Chip({ label, value, color, isGuess = false }) {
  return (
    <div className={`ar-chip${isGuess ? ' is-guess' : ''}`}>
      <span className="ar-chip-label">{label}</span>
      {color && <span className="swatch" style={{ '--c': color }} aria-hidden="true" />}
      <span>{value ?? '—'}</span>
    </div>
  );
}

/** "Am · vi" — the chord and its place in the key. */
const chordText = (chord, key) => {
  if (!chord) return null;
  const role = chordRole(chord, key);
  return role ? `${shortName(chord)} · ${role.numeral}` : shortName(chord);
};

function Hud({ display, harmony, model, session, now, next }) {
  const shown = display?.headline ?? headline(null, session);
  const { key, beats } = harmony;
  const status = statusLine(model, session);
  return (
    <section className="ar-hud" aria-label={t('ar.hud')}>
      <p className="status" data-tone={status.tone} role="status">{status.text}</p>
      <h1 className="ar-title" style={{ color: shown.color ?? 'var(--ink)' }}>{shown.title}</h1>
      <p className="ar-sub">{shown.subtitle}</p>
      <div className="ar-chips">
        <Chip label={t('learn.now')} value={chordText(now, key)} color={now?.color ?? null} />
        <Chip label={t('learn.next')} value={next ? `${chordText(next, key)}?` : null} color={next?.color ?? null} isGuess />
        <Chip label={t('harmony.key')} value={key ? shortName({ root: key.tonic, quality: key.mode }) : null} color={key ? harmonyColor(key.tonic, key.mode) : null} />
      </div>
      <BeatStrip beats={beats} />
    </section>
  );
}

/** Camera view with the live sound colours on top: family aura, chord-coloured frame, beat flashes. */
export default function ArView() {
  useLang();
  const camera = useCamera();
  const listener = useGenreListener();
  const { model, session, display, harmony } = listener;
  const [isFlashOn, setFlash] = useBeatFlashSetting();
  const isActive = ACTIVE.has(session.status) || camera.status === 'starting' || camera.status === 'on';
  const isListening = LIVE.has(session.status);
  const [isChartOpen, setChartOpen] = useState(false);
  const now = isListening ? harmony.changes.at(-1) ?? null : null;
  const next = now ? predictNext(harmony.changes, harmony.key) : null;

  const begin = () => {
    listener.startMicrophone(); // first, while the tap still counts as a user gesture (audio needs one)
    camera.start(camera.facing);
  };
  const end = () => {
    listener.stop();
    camera.stop();
  };

  return (
    <div className={`ar-root${camera.status === 'on' ? ' has-camera' : ''}`}>
      <video ref={camera.videoRef} className={`ar-video${camera.facing === FACING.front ? ' is-mirrored' : ''}`} playsInline muted autoPlay aria-hidden="true" />
      <Aura families={isListening ? display?.aura : null} />
      <ChordGlow change={now} musicalKey={isListening ? harmony.key : null} />
      {isListening && isFlashOn && <ChordBloom change={now} />}
      {isListening && isFlashOn && <BeatPulse beat={harmony.beats.at(-1) ?? null} />}

      <header className="ar-top">
        <a className="btn ghost small" href={import.meta.env.BASE_URL}>← SeeSound</a>
        <div className="ar-top-tools">
          <button type="button" className="btn ghost small" aria-expanded={isChartOpen} onClick={() => setChartOpen((open) => !open)}>{t('ar.colorChart')}</button>
          <LangSwitch />
        </div>
      </header>

      {isChartOpen && (
        <section className="ar-sheet panel" aria-label={t('chart.title')}>
          <button type="button" className="btn ghost small ar-sheet-close" onClick={() => setChartOpen(false)}>{t('ar.close')}</button>
          <ColorChart musicalKey={isListening ? harmony.key : null} current={now} />
        </section>
      )}

      {!isActive && (
        <section className="ar-intro panel">
          <h1 className="ar-intro-title">{t('ar.title')}</h1>
          <p>{t('ar.intro')}</p>
          {camera.errorKey && <p className="ar-error" role="alert">{t(camera.errorKey)}</p>}
          <button type="button" className="btn primary" onClick={begin} disabled={model.status === 'error'}>{t('ar.start')}</button>
        </section>
      )}

      {isActive && (
        <>
          {camera.errorKey && <p className="ar-error ar-toast" role="alert">{t(camera.errorKey)}</p>}
          <Hud display={display} harmony={harmony} model={model} session={session} now={now} next={next} />
          <nav className="ar-actions" aria-label={t('ar.actions')}>
            <button type="button" className="btn ghost small" onClick={camera.flip} disabled={camera.status === 'starting'}>{t('ar.flip')}</button>
            <label className="toggle small">
              <input type="checkbox" checked={isFlashOn} onChange={(event) => setFlash(event.target.checked)} />
              <span>{t('ar.flash')}</span>
            </label>
            <button type="button" className="btn small" onClick={end}>{t('ar.stop')}</button>
          </nav>
        </>
      )}
    </div>
  );
}

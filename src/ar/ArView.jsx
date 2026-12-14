import { useState } from 'react';
import { useBeatFlashSetting } from '../components/Harmony.jsx';
import { LangSwitch } from '../components/nav/AppHeader.jsx';
import { harmonyColor } from '../harmony/colors.js';
import { chordRole, shortName } from '../harmony/theory.js';
import { useGenreListener } from '../hooks/useGenreListener.js';
import { ColorChart } from '../learn/ColorChart.jsx';
import { predictNext } from '../learn/predict.js';
import { statusLine } from '../ui/copy.js';
import { t, useLang } from '../ui/i18n/index.js';
import { keyLabel } from '../ui/i18n/terms.js';
import { FACING } from './camera.js';
import { StaffStrip } from './StaffStrip.jsx';
import { StageLight } from './StageLight.jsx';
import { useCamera } from './useCamera.js';
import { mixHex } from '../visual/stageLight.js';

const ACTIVE = new Set(['starting', 'listening', 'silent']);
// Card swatches use the chord colour softened like the beams' gels, so the HUD matches the light.
const softColor = (chord) => mixHex(harmonyColor(chord.root, chord.quality), '#ffffff', 0.15);
const LIVE = new Set(['listening', 'silent']);

/** "vi · home (tonic)": a chord's place in the key, or nothing before a key is heard. */
const roleText = (chord, key) => {
  const role = chordRole(chord, key);
  return role ? `${role.numeral} · ${t(`learn.fn.${role.function}`)}` : '';
};

/** Now and Next, the two things a player needs at a glance. Fixed sizes, so nothing jumps. */
export function ChordCards({ now, next, musicalKey }) {
  return (
    <section className="ar-cards" aria-label={t('ar.hud')}>
      <div className="ar-card">
        <span className="ar-swatch" style={{ '--c': now ? softColor(now) : 'transparent' }} aria-hidden="true" />
        <div className="ar-card-text">
          <p className="ar-card-label">{t('learn.now')}{now && roleText(now, musicalKey) ? ` · ${roleText(now, musicalKey)}` : ''}</p>
          <p className="ar-card-chord">{now ? shortName(now) : '—'}</p>
        </div>
      </div>
      <div className="ar-card is-next">
        <p className="ar-card-label">{t('learn.next')}</p>
        <p className="ar-card-chord">
          {next && <span className="ar-dot" style={{ '--c': softColor(next) }} aria-hidden="true" />}
          {next ? `${shortName(next)}?` : '—'}
        </p>
      </div>
    </section>
  );
}

/**
 * The camera with coloured stage light on top: each note of the chord is a beam in its colour, fog catches
 * the light, the floor pulses on the beat, and a staff shows the chord now and the likely next one.
 */
export default function ArView() {
  useLang();
  const camera = useCamera();
  const listener = useGenreListener();
  const { model, session, harmony } = listener;
  const [isFlashOn, setFlash] = useBeatFlashSetting();
  const [isChartOpen, setChartOpen] = useState(false);
  const isActive = ACTIVE.has(session.status) || camera.status === 'starting' || camera.status === 'on';
  const isListening = LIVE.has(session.status);
  const now = isListening ? harmony.changes.at(-1) ?? null : null;
  const next = now ? predictNext(harmony.changes, harmony.key) : null;
  const musicalKey = isListening ? harmony.key : null;
  const status = statusLine(model, session);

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
      {isListening && <StageLight chord={now} musicalKey={musicalKey} beat={harmony.beats.at(-1) ?? null} isFlashOn={isFlashOn} />}

      <header className="ar-top">
        <a className="ar-brand" href={import.meta.env.BASE_URL}>SeeSound</a>
        <p className="ar-status" data-tone={status.tone} role="status">{musicalKey ? `${status.text} · ${keyLabel(musicalKey.label)}` : status.text}</p>
        <div className="ar-top-tools">
          <button type="button" className="ar-pill" aria-expanded={isChartOpen} onClick={() => setChartOpen((open) => !open)}>{t('ar.colorChart')}</button>
          <LangSwitch />
        </div>
      </header>

      {isChartOpen && (
        <section className="ar-sheet" aria-label={t('chart.title')}>
          <button type="button" className="ar-pill ar-sheet-close" onClick={() => setChartOpen(false)}>{t('ar.close')}</button>
          <ColorChart musicalKey={musicalKey} current={now} />
        </section>
      )}

      {!isActive && (
        <section className="ar-intro">
          <h1 className="ar-intro-title">{t('ar.title')}</h1>
          <p>{t('ar.intro')}</p>
          {camera.errorKey && <p className="ar-error" role="alert">{t(camera.errorKey)}</p>}
          <button type="button" className="ar-primary" onClick={begin} disabled={model.status === 'error'}>{t('ar.start')}</button>
        </section>
      )}

      {isActive && (
        <>
          {camera.errorKey && <p className="ar-error ar-toast" role="alert">{t(camera.errorKey)}</p>}
          <ChordCards now={now} next={next} musicalKey={musicalKey} />
          <StaffStrip now={now} next={next} label={t('ar.staff')} />
          <section className="ar-sheet-bottom">
            <p className="ar-legend">{t('ar.legend')}</p>
            <nav className="ar-actions" aria-label={t('ar.actions')}>
              <button type="button" className="ar-pill" onClick={camera.flip} disabled={camera.status === 'starting'}>{t('ar.flip')}</button>
              <label className="ar-toggle">
                <input type="checkbox" checked={isFlashOn} onChange={(event) => setFlash(event.target.checked)} />
                <span>{t('ar.flash')}</span>
              </label>
              <button type="button" className="ar-pill is-solid" onClick={end}>{t('ar.stop')}</button>
            </nav>
          </section>
        </>
      )}
    </div>
  );
}

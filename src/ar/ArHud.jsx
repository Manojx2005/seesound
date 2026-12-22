// The camera screen's controls, as in the "Ribbons of sound" design: the chord, large, on top; the effect bar and one
// big round button at the bottom (a column on the right in landscape). Everything else lives
// behind the settings button, so the camera and its effects fill the screen.
import { harmonyColor } from '../harmony/colors.js';
import { shortName } from '../harmony/theory.js';
import { t } from '../ui/i18n/index.js';
import { EffectIcon } from './EffectIcon.jsx';
import { clipTime } from './recording/clip.js';
import { DEFAULT_RIBBON, VISIONS, isRibbon } from './screenFx.js';

/**
 * Top left: what SeeSound hears, as one short reading (the chord now, or that it is waiting for music).
 * The chord is large and glows in its own colour. Fixed height and an ellipsis, so changing chords never move anything.
 */
export function StatusPill({ chord, isMusicOn, fallback }) {
  const text = isMusicOn ? (chord ? shortName(chord) : '…') : fallback;
  const dot = isMusicOn && chord ? harmonyColor(chord.root, chord.quality) : null;
  return (
    <p className={isMusicOn ? 'hud-status is-chord' : 'hud-pill hud-status'} role="status" data-live={isMusicOn} style={dot ? { '--c': dot } : undefined}>
      {!isMusicOn && <span className="hud-dot" aria-hidden="true" />}
      <span className="hud-status-text">{text}</span>
    </p>
  );
}

function GearIcon() {
  return (
    <svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <circle cx="12" cy="12" r="3.2" />
      <path d="M19.4 15a1.7 1.7 0 0 0 .3 1.9l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.9-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.6 1.7 1.7 0 0 0-1.9.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.9 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.6-1.1 1.7 1.7 0 0 0-.3-1.9l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.9.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.9-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.9V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1z" />
    </svg>
  );
}

function FullscreenIcon({ isOn }) {
  const d = isOn ? 'M9 4v5H4M15 4v5h5M9 20v-5H4M15 20v-5h5' : 'M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5';
  return (
    <svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d={d} />
    </svg>
  );
}

/** The top bar: the chord or status on the left; full screen and settings on the right, or the time while recording. */
export function HudTop({ chord, isMusicOn, fallback, isSettingsOpen, onSettings, fullscreen = null, recordedSeconds = null }) {
  return (
    <header className="hud-top">
      <StatusPill chord={chord} isMusicOn={isMusicOn} fallback={fallback} />
      {recordedSeconds !== null && <p className="hud-pill hud-timer" role="timer"><span aria-hidden="true" />{clipTime(recordedSeconds)}</p>}
      {recordedSeconds === null && <div className="hud-top-right">
        {fullscreen?.isSupported && (
          <button type="button" className="hud-icon" aria-label={t(fullscreen.isOn ? 'ar.exitFullscreen' : 'ar.fullscreen')}
            aria-pressed={fullscreen.isOn} onClick={fullscreen.toggle}>
            <FullscreenIcon isOn={fullscreen.isOn} />
          </button>
        )}
        <button type="button" className="hud-icon" aria-label={t('ar.settings')} aria-expanded={isSettingsOpen} onClick={onSettings}>
          <GearIcon />
        </button>
      </div>}
    </header>
  );
}

/**
 * The bottom: the looks in one bar, then the round record button between the one that ends the camera and the song's flower.
 * ribbon: the style 'Ribbons' brings back; onFlower: opens the flower; hasFlower: the song has been heard long enough for one.
 */
export function HudBottom({ effect, ribbon = DEFAULT_RIBBON, onEffect, onStop, isResumeBlocked = false, onResume, recorder = null, onFlower = null, hasFlower = false }) {
  const isRecording = recorder?.status === 'recording' || recorder?.status === 'finishing';
  return (
    <div className="hud-bottom">
      {isResumeBlocked && <button type="button" className="hud-pill hud-resume" onClick={onResume}>{t('ar.resume')}</button>}
      <div className="hud-effects" role="group" aria-label={t('ar.fx.label')}>
        {VISIONS.map((id) => (
          <button key={id} type="button" className="hud-effect" aria-pressed={effect === id} onClick={() => onEffect(id)}><EffectIcon effect={id} />{t(`ar.fx.${id}`)}</button>
        ))}
        <button type="button" className="hud-effect" aria-pressed={isRibbon(effect)} onClick={() => onEffect(ribbon)}><EffectIcon effect="ribbons" />{t('ar.fx.ribbons')}</button>
      </div>
      <div className="hud-actions">
        {!isRecording && (
          <button type="button" className="hud-stop" aria-label={t('ar.stop')} onClick={onStop}>
            <svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" aria-hidden="true"><path d="M6 6l12 12M18 6 6 18" /></svg>
          </button>
        )}
        {recorder?.isSupported && (
          <button type="button" className="hud-record" aria-label={t(isRecording ? 'ar.rec.stop' : 'ar.rec.start')} data-on={isRecording}
            disabled={recorder.status === 'finishing'} onClick={isRecording ? recorder.stop : recorder.start}><span aria-hidden="true" /></button>
        )}
        {onFlower && !isRecording && (
          <button type="button" className="hud-flower" aria-label={t('garden.songFlower')} disabled={!hasFlower} onClick={onFlower}><EffectIcon effect="bloom" /></button>
        )}
      </div>
    </div>
  );
}

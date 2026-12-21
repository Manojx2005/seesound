// The camera screen's controls, as in the "Effects on the screen" design: a status pill and the effect's name on top,
// the effect bar and one big round button at the bottom (a column on the right in landscape). Everything else lives
// behind the settings button, so the camera and its effects fill the screen.
import { harmonyColor } from '../harmony/colors.js';
import { shortName } from '../harmony/theory.js';
import { t } from '../ui/i18n/index.js';
import { EFFECT_MODES } from './screenFx.js';

/**
 * Top left: what SeeSound hears, as one short reading (the chord now, or that it is waiting for music).
 * Fixed height and an ellipsis, so changing chords never move anything.
 */
export function StatusPill({ chord, isMusicOn, fallback }) {
  const text = isMusicOn ? (chord ? shortName(chord) : '…') : fallback;
  const dot = isMusicOn && chord ? harmonyColor(chord.root, chord.quality) : null;
  return (
    <p className="hud-pill hud-status" role="status" data-live={isMusicOn}>
      <span className="hud-dot" style={dot ? { '--c': dot } : undefined} aria-hidden="true" />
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

/** The top bar: status on the left; the effect's name, full screen and the settings button on the right. */
export function HudTop({ chord, isMusicOn, fallback, effect, isSettingsOpen, onSettings, fullscreen = null }) {
  return (
    <header className="hud-top">
      <StatusPill chord={chord} isMusicOn={isMusicOn} fallback={fallback} />
      <div className="hud-top-right">
        <p className="hud-pill hud-effect-name">{t(`ar.fx.${effect}`)}</p>
        {fullscreen?.isSupported && (
          <button type="button" className="hud-icon" aria-label={t(fullscreen.isOn ? 'ar.exitFullscreen' : 'ar.fullscreen')}
            aria-pressed={fullscreen.isOn} onClick={fullscreen.toggle}>
            <FullscreenIcon isOn={fullscreen.isOn} />
          </button>
        )}
        <button type="button" className="hud-icon" aria-label={t('ar.settings')} aria-expanded={isSettingsOpen} onClick={onSettings}>
          <GearIcon />
        </button>
      </div>
    </header>
  );
}

/** The bottom: the four effects in one bar, and the big round stop button. */
export function HudBottom({ effect, onEffect, onStop, isResumeBlocked = false, onResume }) {
  return (
    <div className="hud-bottom">
      {isResumeBlocked && <button type="button" className="hud-pill hud-resume" onClick={onResume}>{t('ar.resume')}</button>}
      <div className="hud-effects" role="group" aria-label={t('ar.fx.label')}>
        {EFFECT_MODES.map((id) => (
          <button key={id} type="button" className="hud-effect" aria-pressed={effect === id} onClick={() => onEffect(id)}>{t(`ar.fx.${id}`)}</button>
        ))}
      </div>
      <button type="button" className="hud-stop" aria-label={t('ar.stop')} onClick={onStop}><span aria-hidden="true" /></button>
    </div>
  );
}

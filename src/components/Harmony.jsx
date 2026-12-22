import { useCallback, useEffect, useState } from 'react';
import { t, useLang } from '../ui/i18n/index.js';

const MAX_FLASH_MS = 400; // a flash fades within this, or within 80 % of a beat at fast tempos
const FLASH_KEY = 'seesound.beatFlash';
const LATE_FLASH_MS = 120; // a beat that is due more than this long ago is skipped rather than flashed late
// A beat where the chord changes flashes at full strength; the others stay softer, so changes stand out.
const FLASH_PEAK = Object.freeze({ change: 0.22, beat: 0.1 });

const flashMs = (bpm) => Math.round(Math.min(MAX_FLASH_MS, bpm ? (0.8 * 60000) / bpm : MAX_FLASH_MS));
const readFlash = () => { try { return localStorage.getItem(FLASH_KEY) !== 'off'; } catch { return true; } };
const saveFlash = (on) => { try { localStorage.setItem(FLASH_KEY, on ? 'on' : 'off'); } catch { /* storage may be blocked */ } };

/** The "flash on each beat" switch, remembered between visits (on by default). */
export function useBeatFlashSetting() {
  const [isOn, setIsOn] = useState(readFlash);
  const setFlash = useCallback((on) => {
    saveFlash(on);
    setIsOn(on);
  }, []);
  return [isOn, setFlash];
}

/** A soft full-screen glow in the beat's colour that fades out. Keyed by beat, so each beat restarts it. */
export function BeatPulse({ beat }) {
  // The delay is measured once per beat, inside the effect: measuring it during render reset the timer on every
  // re-render (the level meter re-renders ~60×/s), so a flash only showed in its "due" window and was cut short.
  const [shown, setShown] = useState(null);
  useEffect(() => {
    if (!beat?.color) return undefined;
    const delay = Number.isFinite(beat.flashAt) ? beat.flashAt - performance.now() : 0;
    if (delay < -LATE_FLASH_MS) return undefined; // too late to line up with the audio: skip it
    if (delay <= 0) {
      setShown(beat);
      return undefined;
    }
    const timer = setTimeout(() => setShown(beat), delay);
    return () => clearTimeout(timer);
  }, [beat]);
  // Once shown, a flash stays mounted until the next one replaces it, so its fade always runs to the end.
  if (!beat?.color || !shown?.color) return null;
  return <div key={shown.id} className="beat-pulse" style={{ '--c': shown.color, '--d': `${flashMs(shown.bpm)}ms`, '--peak': shown.isChange ? FLASH_PEAK.change : FLASH_PEAK.beat }} aria-hidden="true" />;
}

/** The switch for the beat flash, as a full-width row. */
export function BeatFlashSwitch({ isOn, onChange }) {
  useLang();
  return (
    <label className="switch-row">
      <span>{t('harmony.flash')}<small>{t('harmony.flashNote')}</small></span>
      <input type="checkbox" role="switch" aria-label={t('harmony.flash')} checked={isOn} onChange={(event) => onChange(event.target.checked)} />
    </label>
  );
}

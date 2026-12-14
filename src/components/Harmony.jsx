import { useCallback, useEffect, useState } from 'react';
import { harmonyColor } from '../harmony/colors.js';
import { BEAT_HISTORY } from '../harmony/state.js';
import { t, useLang } from '../ui/i18n/index.js';
import { keyLabel } from '../ui/i18n/terms.js';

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

function Fact({ label, value, color = null }) {
  return (
    <div className="fact">
      <dt>{label}</dt>
      <dd>
        {color && <span className="swatch" style={{ '--c': color }} aria-hidden="true" />}
        {value ?? '—'}
      </dd>
    </div>
  );
}

/**
 * Always BEAT_HISTORY slots, newest on the right. Slots are keyed by position, so a new beat
 * changes colours instead of moving elements; only the newest cell animates in.
 */
export function BeatStrip({ beats }) {
  const slots = [...new Array(Math.max(0, BEAT_HISTORY - beats.length)).fill(null), ...beats.slice(-BEAT_HISTORY)];
  return (
    <ol className="beat-strip" aria-label={t('harmony.beatStrip')}>
      {slots.map((beat, i) => {
        const isNewest = i === slots.length - 1;
        return (
          <li key={i}>
            {beat && (
              <span key={isNewest ? beat.id : 'cell'} className={`beat-cell${isNewest ? ' is-new' : ''}`} style={{ '--c': beat.color ?? 'transparent' }}>
                <span className="sr-only">{beat.chord?.isClear ? beat.chord.label : t('harmony.noChord')}</span>
              </span>
            )}
          </li>
        );
      })}
    </ol>
  );
}

function noteText(beats, isListening) {
  if (beats.length > 0) return t('harmony.noteBeats');
  return isListening ? t('harmony.noteListening') : t('harmony.noteIdle');
}

/** Key, current chord, tempo, a strip with the colour of each recent beat, and the flash switch. */
export function HarmonyCard({ harmony, isListening, isFlashOn = true, onFlashChange = () => {} }) {
  useLang();
  const { key, chord, bpm, beats } = harmony;
  const clearChord = chord?.isClear ? chord : null;
  return (
    <section className="harmony" aria-label={t('harmony.title')}>
      <h2 className="list-title">{t('harmony.title')}</h2>
      <dl className="harmony-facts">
        <Fact label={t('harmony.key')} value={keyLabel(key?.label)} color={key ? harmonyColor(key.tonic, key.mode) : null} />
        <Fact label={t('harmony.chord')} value={clearChord?.label} color={clearChord ? harmonyColor(clearChord.root, clearChord.quality) : null} />
        <Fact label={t('harmony.tempo')} value={bpm ? `${Math.round(bpm)} BPM` : null} />
      </dl>
      <BeatStrip beats={beats} />
      <p className="harmony-note">{noteText(beats, isListening)}</p>
      <label className="toggle">
        <input type="checkbox" checked={isFlashOn} onChange={(event) => onFlashChange(event.target.checked)} />
        <span>{t('harmony.flash')}</span>
      </label>
    </section>
  );
}

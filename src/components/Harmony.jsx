import { useCallback, useState } from 'react';
import { harmonyColor } from '../harmony/colors.js';
import { BEAT_HISTORY } from '../harmony/state.js';

const MAX_FLASH_MS = 400; // a flash fades within this, or within 80 % of a beat at fast tempos
const NO_CHORD = 'no clear chord';
const FLASH_KEY = 'seesound.beatFlash';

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
  if (!beat?.color) return null;
  return <div key={beat.id} className="beat-pulse" style={{ '--c': beat.color, '--d': `${flashMs(beat.bpm)}ms` }} aria-hidden="true" />;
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
function BeatStrip({ beats }) {
  const slots = [...new Array(Math.max(0, BEAT_HISTORY - beats.length)).fill(null), ...beats.slice(-BEAT_HISTORY)];
  return (
    <ol className="beat-strip" aria-label="Colours of the last beats">
      {slots.map((beat, i) => {
        const isNewest = i === slots.length - 1;
        return (
          <li key={i}>
            {beat && (
              <span key={isNewest ? beat.id : 'cell'} className={`beat-cell${isNewest ? ' is-new' : ''}`} style={{ '--c': beat.color ?? 'transparent' }}>
                <span className="sr-only">{beat.chord?.isClear ? beat.chord.label : NO_CHORD}</span>
              </span>
            )}
          </li>
        );
      })}
    </ol>
  );
}

function noteText(beats, isListening) {
  if (beats.length > 0) return 'Beats take their chord’s colour; minor is darker.';
  return isListening ? 'Listening for a steady beat…' : 'Start listening to see the key, chords and beat as colours.';
}

/** Key, current chord, tempo, a strip with the colour of each recent beat, and the flash switch. */
export function HarmonyCard({ harmony, isListening, isFlashOn = true, onFlashChange = () => {} }) {
  const { key, chord, bpm, beats } = harmony;
  const clearChord = chord?.isClear ? chord : null;
  return (
    <section className="harmony" aria-label="Key, chord and beat">
      <h2 className="list-title">Key, chord and beat</h2>
      <dl className="harmony-facts">
        <Fact label="Key" value={key?.label} color={key ? harmonyColor(key.tonic, key.mode) : null} />
        <Fact label="Chord" value={clearChord?.label} color={clearChord ? harmonyColor(clearChord.root, clearChord.quality) : null} />
        <Fact label="Tempo" value={bpm ? `${Math.round(bpm)} BPM` : null} />
      </dl>
      <BeatStrip beats={beats} />
      <p className="harmony-note">{noteText(beats, isListening)}</p>
      <label className="toggle">
        <input type="checkbox" checked={isFlashOn} onChange={(event) => onFlashChange(event.target.checked)} />
        <span>Flash the screen on each beat</span>
      </label>
    </section>
  );
}

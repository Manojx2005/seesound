import { useCallback, useEffect, useReducer, useRef, useState } from 'react';
import { usePalette } from '../../hooks/usePalette.js';
import { readInstrument } from '../../learn/ChordDiagram.jsx';
import { soundFor } from '../../learn/instruments.js';
import { Icon } from '../../ui/icons.jsx';
import { t, useLang } from '../../ui/i18n/index.js';
import { saveFile } from '../../ui/shareFile.js';
import { createExample, SPEEDS } from '../example.js';
import { keepOwn } from '../keptScores.js';
import { letterOf } from '../noteNames.js';
import { Rest, Stem } from '../noteShapes.jsx';
import { flagsOf } from '../staffLayout.js';
import '../score.css';
import { edit, HIGHEST, LENGTHS, letterAt, LOWEST, METRES, midiOf, noteOf, piecesOf, startEditing } from './draft.js';
import { SheetPage } from './SheetPage.jsx';
import { toMusicXml } from './toMusicXml.js';
import { useOctaves, WriteKeys } from './WriteKeys.jsx';
import './write.css';

const SAVE_MS = 400;
const FIRST_KEY = Object.freeze({ G: 60, F: 48 });
const LETTER_KEYS = 'cdefgab';
const LENGTH_NAMES = Object.freeze({ 4: 'whole', 2: 'half', 1: 'quarter', 0.5: 'eighth', 0.25: 'sixteenth' });
const DOT = 1.5;
const isDotted = (beats) => !LENGTHS.includes(beats);
const plainOf = (beats) => (isDotted(beats) ? beats / DOT : beats);

function LengthIcon({ beats }) {
  const isHollow = beats >= 2;
  return (
    <svg className="write-length" viewBox="-11 -34 30 42" aria-hidden="true">
      {beats < 4 && <Stem stem={{ x: 6, from: -1, to: -29, flags: flagsOf(beats) }} />}
      <ellipse rx="7" ry="5.200" transform="rotate(-20)" fill={isHollow ? 'none' : 'currentColor'} stroke="currentColor" strokeWidth={isHollow ? 2.6 : 1} />
    </svg>
  );
}

const RestIcon = ({ beats }) => <svg className="write-length" viewBox="-14 -38 28 36" aria-hidden="true"><Rest x={0} beats={beats} /></svg>;

/** The app playing the sheet from a place in it. index: the item that sounds, or null. */
function usePlayback() {
  const [example] = useState(createExample);
  const [index, setIndex] = useState(null);
  const run = useRef(0);
  useEffect(() => () => { run.current += 1; example.close(); }, [example]);
  const stop = useCallback(() => { run.current += 1; example.stop(); setIndex(null); }, [example]);
  const play = (items, from) => {
    const sound = soundFor(readInstrument());
    let beat = 0;
    const timed = items.map((item, i) => { const at = beat; beat += item.beats; return { ...item, i, at }; });
    const mine = (run.current += 1);
    setIndex(from);
    example.play({
      events: timed.filter(({ notes }) => notes.length).map(({ at, beats, notes }) => ({ beat: at, beats, midis: notes.map(midiOf), sound })),
      marks: timed.map(({ at }) => at), from: timed[from].at, to: beat, speed: SPEEDS.normal,
      onStep: (next) => { if (run.current === mine) setIndex(next); },
      onEnd: () => { if (run.current === mine) setIndex(null); },
    });
  };
  const sound = (midi) => example.sound(soundFor(readInstrument()), midi);
  return { index, play, stop, sound };
}

/** The key nearest to the last note with this letter, for typing notes on a computer's keyboard. */
function typedNote(letter, last, lowest) {
  const from = last ?? noteOf(lowest).diatonic;
  const step = LETTER_KEYS.indexOf(letter);
  const base = Math.floor(from / 7) * 7 + step;
  const diatonic = [base - 7, base, base + 7].reduce((best, one) => (Math.abs(one - from) < Math.abs(best - from) ? one : best));
  return { diatonic, alter: 0 };
}

const inRange = (note) => midiOf(note) >= LOWEST && midiOf(note) <= HIGHEST;

/**
 * Writing a sheet: press keys, see the notes, listen, practise. It is kept by itself after every change.
 * start: { id, draft }. onChange(draft) tells what is on the page now, onPractise(draft) and onClose() leave it.
 */
export function SheetWriter({ start, onChange, onPractise, onClose }) {
  useLang();
  usePalette();
  const [state, dispatch] = useReducer(edit, start.draft, startEditing);
  const { draft, at, isOn, past } = state;
  const { items } = draft;
  const [beats, setBeats] = useState(1);
  const [isTogether, setTogether] = useState(false);
  const [isFlat, setFlat] = useState(false);
  const [lowest, setLowest] = useState(FIRST_KEY[draft.clef]);
  const [isUnsaved, setUnsaved] = useState(false);
  const [keysRef, octaves] = useOctaves();
  const playback = usePlayback();
  const chosen = isOn ? items[at] : null;
  const length = chosen?.beats ?? beats;
  const hasNotes = items.some(({ notes }) => notes.length);

  const first = useRef(draft);
  const latest = useRef(draft);
  useEffect(() => {
    latest.current = draft;
    onChange(draft);
    if (draft === first.current) return undefined; // nothing was changed
    const timer = setTimeout(async () => setUnsaved(!(await keepOwn(start.id, draft))), SAVE_MS);
    return () => clearTimeout(timer);
  }, [draft, onChange, start.id]);
  useEffect(() => () => { if (latest.current !== first.current) keepOwn(start.id, latest.current); }, [start.id]);

  const { stop } = playback;
  const press = useCallback((action) => { stop(); dispatch(action); }, [stop]);
  const act = press;
  const write = (note) => {
    if (!inRange(note)) return;
    act({ type: 'note', note, beats, isTogether });
    playback.sound(midiOf(note));
  };
  const setLength = (next) => { setBeats(next); if (isOn) act({ type: 'beats', beats: next }); };
  const spell = () => { setFlat(!isFlat); if (isOn) act({ type: 'spell', isFlat: !isFlat }); };
  const listen = () => {
    if (playback.index !== null) playback.stop();
    else playback.play(items, at < items.length ? at : 0);
  };
  const shift = (by) => setLowest((from) => Math.min(HIGHEST - octaves * 12, Math.max(LOWEST, from + by)));
  const setClef = (clef) => { act({ type: 'clef', clef }); setLowest(FIRST_KEY[clef]); };
  const save = () => saveFile(new File([toMusicXml({ ...draft, title: titleOf(draft) })], `${titleOf(draft).replace(/[\\/:*?"<>|]/g, '-')}.musicxml`, { type: 'application/vnd.recordare.musicxml+xml' }));

  const onKeyDown = (event) => {
    const { key, target } = event;
    if (/^(INPUT|SELECT|TEXTAREA)$/.test(target.tagName) || event.altKey || document.querySelector('dialog[open]')) return;
    if (event.ctrlKey || event.metaKey) {
      if (key.toLowerCase() !== 'z' || event.shiftKey) return;
      event.preventDefault();
      act({ type: 'undo' });
      return;
    }
    const near = items.slice(0, isOn ? at + 1 : at).findLast(({ notes }) => notes.length)?.notes.at(-1).diatonic;
    const actions = {
      ArrowLeft: () => act({ type: 'move', by: -1 }), ArrowRight: () => act({ type: 'move', by: 1 }),
      Backspace: () => act({ type: 'remove' }), Delete: () => act({ type: 'remove' }), r: () => act({ type: 'rest', beats: length }), '.': () => toggleDot(),
    };
    const letter = key.toLowerCase();
    const run = actions[key] ?? actions[letter] ?? (LETTER_KEYS.includes(letter) && letter.length === 1 ? () => write(typedNote(letter, near, lowest)) : /^[1-5]$/.test(key) ? () => setLength(LENGTHS[key - 1]) : null);
    if (!run) return;
    event.preventDefault();
    run();
  };
  const toggleDot = () => setLength(isDotted(length) ? plainOf(length) : length * DOT);
  const keyHandler = useRef(onKeyDown);
  useEffect(() => { keyHandler.current = onKeyDown; });
  useEffect(() => {
    const listener = (event) => keyHandler.current(event);
    addEventListener('keydown', listener);
    return () => removeEventListener('keydown', listener);
  }, []);

  const shownAt = playback.index ?? at;
  const bar = piecesOf(draft).find(({ item }) => item === at)?.bar;
  const said = chosen ? `${t('score.bar', { bar: bar + 1 })} · ${chosen.notes.length ? chosen.notes.map((note) => letterOf({ ...note, letter: letterAt(note.diatonic) })).join(' ') : t('write.rest')}` : null;
  const status = isUnsaved ? t('write.unsaved') : said ?? t(items.length ? 'write.next' : 'write.empty');
  return (
    <main className="learn-view write-view" id="view-learn" role="tabpanel" aria-labelledby="tab-learn">
      <header className="write-head">
        <button type="button" className="icon-button write-back" aria-label={t('write.close')} title={t('write.close')} onClick={onClose}><Icon name="chevron" /></button>
        <h1><input value={draft.title} maxLength={60} placeholder={t('write.untitled')} aria-label={t('write.name')} autoComplete="off" onChange={(event) => dispatch({ type: 'title', title: event.target.value })} onKeyDown={(event) => { if (event.key === 'Enter') event.currentTarget.blur(); }} /></h1>
        <button type="button" className="pill" disabled={!hasNotes} onClick={() => onPractise({ ...draft, title: titleOf(draft) })}>{t('write.practise')}</button>
      </header>
      <div className="write-set">
        <select className="select" aria-label={t('write.metre')} value={draft.beatsPerBar} onChange={(event) => act({ type: 'metre', beatsPerBar: Number(event.target.value) })}>{METRES.map((count) => <option key={count} value={count}>{count}/4</option>)}</select>
        <select className="select" aria-label={t('write.clef')} value={draft.clef} onChange={(event) => setClef(event.target.value)}>{['G', 'F'].map((clef) => <option key={clef} value={clef}>{t(`write.clef.${clef}`)}</option>)}</select>
        <button type="button" className="text-button" disabled={!hasNotes} onClick={save}>{t('write.file')}</button>
      </div>
      <SheetPage draft={draft} at={shownAt} isOn={isOn || playback.index !== null} onPress={press} />
      <p className="write-status" role="status" data-tone={isUnsaved ? 'error' : undefined}>{status}</p>
      <div className="write-tools">
        <div className="segmented write-lengths" role="radiogroup" aria-label={t('write.length')}>
          {LENGTHS.map((value) => <button key={value} type="button" role="radio" aria-checked={plainOf(length) === value} aria-label={t(`write.length.${LENGTH_NAMES[value]}`)} title={t(`write.length.${LENGTH_NAMES[value]}`)} onClick={() => setLength(isDotted(length) ? value * DOT : value)}><LengthIcon beats={value} /></button>)}
        </div>
        <div className="write-row">
          <button type="button" className="pill is-quiet" aria-pressed={isDotted(length)} onClick={toggleDot}>{t('write.dot')}</button>
          <button type="button" className="pill is-quiet write-rest" aria-label={t('write.rest')} title={t('write.rest')} onClick={() => act({ type: 'rest', beats: length })}><RestIcon beats={plainOf(length)} /></button>
          <button type="button" className="pill is-quiet" aria-pressed={isTogether} onClick={() => setTogether(!isTogether)}>{t('write.together')}</button>
          <button type="button" className="pill is-quiet" aria-label={t('write.flat')} aria-pressed={isFlat} onClick={spell}>{isFlat ? '♭' : '♯'}</button>
        </div>
        <WriteKeys innerRef={keysRef} lowest={lowest} octaves={octaves} isFlat={isFlat} down={chosen?.notes.map(midiOf) ?? []} onKey={write} />
        <div className="write-row write-actions">
          <button type="button" className="pill is-quiet" disabled={lowest <= LOWEST} onClick={() => shift(-12)}>{t('write.lower')}</button>
          <button type="button" className="pill is-quiet" disabled={lowest >= HIGHEST - octaves * 12} onClick={() => shift(12)}>{t('write.higher')}</button>
          <button type="button" className="pill is-quiet" disabled={!past.length} onClick={() => act({ type: 'undo' })}>{t('write.undo')}</button>
          <button type="button" className="pill is-quiet" disabled={!items[isOn ? at : at - 1]} onClick={() => act({ type: 'remove' })}>{t('write.delete')}</button>
          <button type="button" className="pill is-quiet" disabled={!hasNotes} aria-pressed={playback.index !== null} onClick={listen}>{t(playback.index === null ? 'score.example' : 'score.example.stop')}</button>
        </div>
      </div>
    </main>
  );
}

export const titleOf = ({ title }) => title.trim() || t('write.untitled');

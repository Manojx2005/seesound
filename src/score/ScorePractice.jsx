import { useEffect, useMemo, useSyncExternalStore } from 'react';
import { noteColor } from '../harmony/palette.js';
import { chordColor } from '../harmony/colors.js';
import { inkOn } from '../harmony/ink.js';
import { shortName } from '../harmony/theory.js';
import { usePalette } from '../hooks/usePalette.js';
import { spellNote } from '../sound/notes/spelling.js';
import { t, useLang } from '../ui/i18n/index.js';
import { guitarShape, placeNotes } from '../learn/shapes.js';
import { CapoStepper } from '../learn/CapoStepper.jsx';
import { InstrumentSwitch, useInstrument } from '../learn/ChordDiagram.jsx';
import { scoreOf } from './playThrough.js';
import { writtenPitch } from './capoSheet.js';
import { ScoreChord } from './ScoreChord.jsx';
import { chordAt } from './useScorePractice.js';
import { StaffStrip } from './StaffStrip.jsx';
import { SOUNDS_AS } from './soundsAs.js';
import { layoutStaff } from './staffLayout.js';
import './score.css';

const accidental = (alter) => (alter < 0 ? '♭' : '♯').repeat(Math.abs(alter));
const BEAT_SLACK = 0.01;
const STRINGS = 6;
const pitchClass = (midi) => ((midi % 12) + 12) % 12;

/** How far a transposing instrument's written notes are from what sounds, so a heard note is named as its player reads it. */
export const writtenShift = (note) => writtenPitch(note) - note.midi;

function choiceName({ part, index, staff, isHand }) {
  const name = part.name ?? t('score.partNumber', { number: index + 1 });
  return isHand ? `${name} · ${t({ null: 'score.hands', 0: 'score.right', 1: 'score.left' }[staff])}` : name;
}

/** The chord names to write above the staff, by step: where a chord begins, as on a song sheet. */
function chordLabels(steps, chords, key) {
  const names = chords.map(({ chord }) => shortName(chord, { key }));
  return new Map(chords.flatMap(({ beat, chord }, i) => {
    if (i > 0 && names[i - 1] === names[i]) return [];
    const at = steps.findIndex((step) => step.beat >= beat - BEAT_SLACK);
    return at < 0 || steps[at].beat >= (chords[i + 1]?.beat ?? Infinity) ? [] : [[at, { name: names[i], color: chordColor(chord) }]];
  }));
}

function NoteTile({ note, isHeard }) {
  const colour = noteColor(pitchClass(note.shown ?? note.midi));
  return (
    <li className="note-tile" data-heard={isHeard} data-wide={note.alter !== 0} style={{ '--c': colour, '--on-c': inkOn(colour) }}>
      {note.letter}{accidental(note.alter)}<small>{Math.floor(note.diatonic / 7)}</small>
    </li>
  );
}

/** The notes to play now, as the drawing marks them: with the letter and colour of their tiles. */
const marksOf = (step, capo) => step.notes.map((note) => ({
  midi: note.midi - capo, label: `${note.letter}${accidental(note.alter)}`, color: noteColor(pitchClass(note.shown ?? note.midi)),
}));

/** On the tile, where a guitar has its note, in words: "C4" alone does not say it. With a capo, frets are counted from it. */
function NotePlace({ note, chord, capo }) {
  const [place] = placeNotes([note.midi - capo], guitarShape(chord)) ?? [];
  if (!place) return null;
  return (
    <p className="note-place" style={{ '--on-c': inkOn(noteColor(pitchClass(note.shown ?? note.midi))) }}>
      <span>{t('score.string', { string: STRINGS - place.string })}</span>
      <span>{place.fret ? t('score.fret', { fret: place.fret }) : t('score.openString')}</span>
    </p>
  );
}

function statusOf(view, step, isListening, isThrough, musicalKey) {
  if (!isListening) return { text: t('score.start') };
  if (isThrough) return { text: t(view.isStarted ? 'score.through.playing' : 'score.through.ready') };
  if (view.heardChord) {
    const root = pitchClass(view.heardChord.root + writtenShift(step.notes[0]));
    return { text: t('score.heardChord', { chord: shortName({ ...view.heardChord, root }, { key: musicalKey }) }), isWrong: true };
  }
  if (view.isUnclear) return { text: t('score.unclear') };
  if (view.wrong === null) return { text: t('score.play') };
  const name = spellNote(view.wrong + writtenShift(step.notes[0]));
  return { text: t('score.heardNote', { letter: name.letter, solfege: name.fixedDo.replace(/-?\d+$/, '') }), isWrong: true };
}

/** After the last note: how it went, and the bars worth another try. */
function Result({ view, steps, measures, isThrough, follower, onPractise, onOther }) {
  const total = steps.length;
  const right = total - view.missed.length;
  const bars = [...new Set(view.missed.map((index) => steps[index].measure))].sort((a, b) => a - b);
  return (
    <section className="score-result">
      {isThrough ? (
        <>
          <h2 className="score-mark" aria-label={t('score.through.mark', { mark: scoreOf(total, view.missed.length) })}>{scoreOf(total, view.missed.length)}<span>/100</span></h2>
          <p>{t('score.through.result', { right, total })}</p>
          {view.index < total - 1 && <p>{t('score.through.stopped', { bar: measures[steps[view.index].measure].label })}</p>}
        </>
      ) : (
        <>
          <h2>{t('score.done')}</h2>
          <p>{t('score.result', { right, total })}</p>
        </>
      )}
      {bars.length > 0 && (
        <div className="score-retry">
          <h3>{t('score.retry')}</h3>
          <div>{bars.map((bar) => (
            <button key={bar} type="button" className="pill is-quiet" aria-label={t('score.bar', { bar: measures[bar].label })}
              onClick={() => onPractise(steps.findIndex(({ measure }) => measure === bar))}>{measures[bar].label}</button>
          ))}</div>
        </div>
      )}
      <div className="score-result-next">
        <button type="button" className="pill" onClick={follower.restart}>{t('score.replay')}</button>
        <button type="button" className="pill is-quiet" onClick={onOther}>{t('score.other')}</button>
      </div>
    </section>
  );
}

/** Wait at each note, or play to the end and be marked. */
function ModeSwitch({ isThrough, onChange }) {
  return (
    <div className="segmented" role="radiogroup" aria-label={t('score.mode')}>
      {[false, true].map((value) => (
        <button key={String(value)} type="button" role="radio" aria-checked={isThrough === value} onClick={() => isThrough !== value && onChange(value)}>
          {t(value ? 'score.mode.through' : 'score.mode.wait')}
        </button>
      ))}
    </div>
  );
}

/** Playing from one's own score: the note to play now, the staff, and whether what is heard is right. */
export function ScorePractice({ practice, isListening, onOther }) {
  useLang();
  usePalette();
  const { score, choices, choice, choose, sound, chooseSound, steps, follower, attach, close, isThrough, chooseThrough, practiseFrom } = practice;
  useEffect(() => { attach(follower); return () => attach(null); }, [attach, follower]); // it listens only while it is on the screen
  const view = useSyncExternalStore(follower.subscribe, follower.get);
  const layout = useMemo(() => layoutStaff(choice.part, steps, choice.staff), [choice, steps]);
  const [instrument, setInstrument] = useInstrument();
  const { chords, musicalKey } = practice;
  const step = steps[view.index];
  const { measures } = choice.part;
  const chord = chordAt(chords, step.beat);
  const labels = useMemo(() => chordLabels(steps, chords, musicalKey), [steps, chords, musicalKey]);
  const status = statusOf(view, step, isListening, isThrough, musicalKey);

  const goBack = () => {
    const isAtStart = view.index === 0 || steps[view.index - 1].measure !== step.measure;
    const bar = isAtStart && view.index > 0 ? steps[view.index - 1].measure : step.measure;
    follower.jump(steps.findIndex(({ measure }) => measure === bar));
  };

  return (
    <main className="learn-view score-view" id="view-learn" role="tabpanel" aria-labelledby="tab-learn">
      <h1 className="sr-only">{score.title}</h1>
      {view.isDone ? <Result view={view} steps={steps} measures={measures} isThrough={isThrough} follower={follower} onPractise={practiseFrom} onOther={onOther} /> : (
        <>
          <section className="score-stage" style={{ '--count': step.notes.length }}>
            <div className="score-note">
              <ul className="note-tiles">
                {step.notes.toSorted((a, b) => a.midi - b.midi).map((note) => <NoteTile key={note.midi} note={note} isHeard={view.heard.includes(note.midi)} />)}
              </ul>
              {instrument === 'guitar' && step.notes.length === 1 && <NotePlace note={step.notes[0]} chord={chord} capo={practice.capo} />}
              <p className="score-status" role="status" data-wrong={Boolean(status.isWrong)}>{status.text}</p>
            </div>
            <ScoreChord chord={chord} musicalKey={musicalKey} instrument={instrument} marks={marksOf(step, practice.capo)} isNamed={practice.areNamed} />
            <div className="score-progress">
              <strong aria-hidden="true">{view.index + 1}<span>/{steps.length}</span></strong>
              <span className="sr-only">{t('score.progress', { now: view.index + 1, total: steps.length })}</span>
              <p>{t('score.bar', { bar: measures[step.measure].label })}</p>
            </div>
          </section>
          <StaffStrip layout={layout} index={view.index} missed={view.missed} labels={labels} />
        </>
      )}
      <div className="learn-controls">
        <ModeSwitch isThrough={isThrough} onChange={chooseThrough} />
        {practice.hasCapo && !view.isDone && <CapoStepper capo={practice.capo} onChange={practice.setCapo} />}
        {choices.length > 1 && (
          <select className="select" aria-label={t('score.part')} value={choice.id} onChange={(event) => choose(event.target.value)}>
            {choices.map((item) => <option key={item.id} value={item.id}>{choiceName(item)}</option>)}
          </select>
        )}
        {sound && (
          <select className="select" aria-label={t('score.sound')} title={t('score.sound')} value={sound} onChange={(event) => chooseSound(event.target.value)}>
            {SOUNDS_AS.map(({ id }) => <option key={id} value={id}>{t(`score.sound.${id}`)}</option>)}
          </select>
        )}
        {!view.isDone && <InstrumentSwitch instrument={instrument} onChange={setInstrument} />}
        {!view.isDone && (
          <>
            {isThrough ? <button type="button" className="pill is-quiet" disabled={!view.isStarted} onClick={follower.finish}>{t('score.through.finish')}</button> : (
              <>
                <button type="button" className="pill is-quiet" onClick={goBack}>{t('score.back')}</button>
                <button type="button" className="pill is-quiet" onClick={follower.skip}>{t('score.skip')}</button>
              </>
            )}
            <button type="button" className="pill is-quiet" onClick={follower.restart}>{t('score.again')}</button>
            <button type="button" className="pill is-quiet" onClick={onOther}>{t('score.other')}</button>
          </>
        )}
        <button type="button" className="pill is-quiet" onClick={close}>{t('score.close')}</button>
      </div>
    </main>
  );
}

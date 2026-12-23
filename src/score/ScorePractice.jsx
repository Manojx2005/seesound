import { useEffect, useMemo, useSyncExternalStore } from 'react';
import { noteColor } from '../harmony/palette.js';
import { inkOn } from '../harmony/ink.js';
import { usePalette } from '../hooks/usePalette.js';
import { spellNote } from '../sound/notes/spelling.js';
import { t, useLang } from '../ui/i18n/index.js';
import { StaffStrip } from './StaffStrip.jsx';
import { SOUNDS_AS } from './soundsAs.js';
import { layoutStaff } from './staffLayout.js';
import './score.css';

const SEMITONES = [0, 2, 4, 5, 7, 9, 11];
const accidental = (alter) => (alter < 0 ? '♭' : '♯').repeat(Math.abs(alter));
const pitchClass = (midi) => ((midi % 12) + 12) % 12;

/** How far a transposing instrument's written notes are from what sounds, so a heard note is named as its player reads it. */
export function writtenShift({ midi, diatonic, alter }) {
  return 12 * (Math.floor(diatonic / 7) + 1) + SEMITONES[diatonic % 7] + alter - midi;
}

function choiceName({ part, index, staff, isHand }) {
  const name = part.name ?? t('score.partNumber', { number: index + 1 });
  return isHand ? `${name} · ${t({ null: 'score.hands', 0: 'score.right', 1: 'score.left' }[staff])}` : name;
}

function NoteTile({ note, isHeard }) {
  const colour = noteColor(pitchClass(note.midi));
  return (
    <li className="note-tile" data-heard={isHeard} data-wide={note.alter !== 0} style={{ '--c': colour, '--on-c': inkOn(colour) }}>
      {note.letter}{accidental(note.alter)}<small>{Math.floor(note.diatonic / 7)}</small>
    </li>
  );
}

function statusOf(view, step, isListening) {
  if (!isListening) return { text: t('score.start') };
  if (view.wrong === null) return { text: t('score.play') };
  const name = spellNote(view.wrong + writtenShift(step.notes[0]));
  return { text: t('score.heardNote', { letter: name.letter, solfege: name.fixedDo.replace(/-?\d+$/, '') }), isWrong: true };
}

/** After the last note: how it went, and the bars worth another try. */
function Result({ view, steps, measures, follower, onOther }) {
  const bars = [...new Set(view.missed.map((index) => steps[index].measure))].sort((a, b) => a - b);
  return (
    <section className="score-result">
      <h2>{t('score.done')}</h2>
      <p>{t('score.result', { right: steps.length - view.missed.length, total: steps.length })}</p>
      {bars.length > 0 && (
        <div className="score-retry">
          <h3>{t('score.retry')}</h3>
          <div>{bars.map((bar) => (
            <button key={bar} type="button" className="pill is-quiet" aria-label={t('score.bar', { bar: measures[bar].label })}
              onClick={() => follower.jump(steps.findIndex(({ measure }) => measure === bar))}>{measures[bar].label}</button>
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

/** Playing from one's own score: the note to play now, the staff, and whether what is heard is right. It waits for each note. */
export function ScorePractice({ practice, isListening, onOther }) {
  useLang();
  usePalette();
  const { score, choices, choice, choose, sound, chooseSound, steps, follower, attach, close } = practice;
  useEffect(() => { attach(follower); return () => attach(null); }, [attach, follower]); // it listens only while it is on the screen
  const view = useSyncExternalStore(follower.subscribe, follower.get);
  const layout = useMemo(() => layoutStaff(choice.part, steps, choice.staff), [choice, steps]);
  const step = steps[view.index];
  const { measures } = choice.part;
  const status = statusOf(view, step, isListening);

  const goBack = () => {
    const isAtStart = view.index === 0 || steps[view.index - 1].measure !== step.measure;
    const bar = isAtStart && view.index > 0 ? steps[view.index - 1].measure : step.measure;
    follower.jump(steps.findIndex(({ measure }) => measure === bar));
  };

  return (
    <main className="learn-view score-view" id="view-learn" role="tabpanel" aria-labelledby="tab-learn">
      <h1 className="sr-only">{score.title}</h1>
      {view.isDone ? <Result view={view} steps={steps} measures={measures} follower={follower} onOther={onOther} /> : (
        <>
          <section className="score-stage" style={{ '--count': step.notes.length }}>
            <div>
              <ul className="note-tiles">
                {step.notes.toSorted((a, b) => a.midi - b.midi).map((note) => <NoteTile key={note.midi} note={note} isHeard={view.heard.includes(note.midi)} />)}
              </ul>
              <p className="score-status" role="status" data-wrong={Boolean(status.isWrong)}>{status.text}</p>
            </div>
            <div className="score-progress">
              <strong aria-hidden="true">{view.index + 1}<span>/{steps.length}</span></strong>
              <span className="sr-only">{t('score.progress', { now: view.index + 1, total: steps.length })}</span>
              <p>{t('score.bar', { bar: measures[step.measure].label })}</p>
            </div>
          </section>
          <StaffStrip layout={layout} index={view.index} missed={view.missed} />
        </>
      )}
      <div className="learn-controls">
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
        {!view.isDone && (
          <>
            <button type="button" className="pill is-quiet" onClick={goBack}>{t('score.back')}</button>
            <button type="button" className="pill is-quiet" onClick={follower.skip}>{t('score.skip')}</button>
            <button type="button" className="pill is-quiet" onClick={follower.restart}>{t('score.again')}</button>
            <button type="button" className="pill is-quiet" onClick={onOther}>{t('score.other')}</button>
          </>
        )}
        <button type="button" className="pill is-quiet" onClick={close}>{t('score.close')}</button>
      </div>
    </main>
  );
}

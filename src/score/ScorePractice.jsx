import { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react';
import { chordColor } from '../harmony/colors.js';
import { shortName } from '../harmony/theory.js';
import { usePalette } from '../hooks/usePalette.js';
import { playsLine } from '../learn/instruments.js';
import { t, useLang } from '../ui/i18n/index.js';
import { scoreOf } from './playThrough.js';
import { writtenPitch } from './capoSheet.js';
import { heardNames } from './noteNames.js';
import { NoteGame } from './NoteGame.jsx';
import { ScoreMenu } from './ScoreMenu.jsx';
import { ScoreStage } from './ScoreStage.jsx';
import { chordAt } from './useScorePractice.js';
import { SongLane } from './SongLane.jsx';
import { WhoPlays } from './WhoPlays.jsx';
import { StaffStrip } from './StaffStrip.jsx';
import { layoutStaff } from './staffLayout.js';
import { useExample } from './useExample.js';
import './score.css';

const BEAT_SLACK = 0.01;
const ECHO_MS = 500; // the example dies away before listening goes on
const VIEW_KEY = 'seesound.score.view';
const EASY_KEY = 'seesound.score.easy';
const pitchClass = (midi) => ((midi % 12) + 12) % 12;

/** How far a transposing instrument's written notes are from what sounds, so a heard note is named as its player reads it. */
export const writtenShift = (note) => writtenPitch(note) - note.midi;

/** A setting that is on or off, remembered between visits. */
function useKeptFlag(key) {
  const [isOn, setOn] = useState(() => { try { return localStorage.getItem(key) === '1'; } catch { return false; } });
  const choose = useCallback((next) => {
    setOn(next);
    try { localStorage.setItem(key, next ? '1' : '0'); } catch { /* storage may be blocked */ }
  }, [key]);
  return [isOn, choose];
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

/** The right letter, but in an octave that was not wanted: naming it would only repeat what is on the tile. */
function octaveText(wrong, notes) {
  const same = notes.find(({ midi }) => pitchClass(midi) === pitchClass(wrong));
  return same && t(wrong > same.midi ? 'score.tooHigh' : 'score.tooLow');
}

function statusOf({ view, step, isListening, isThrough, musicalKey, isChord, example, isAlong }) {
  if (example.isPlaying) return { text: t(isAlong ? 'score.example.along' : 'score.example.playing') };
  if (!isListening) return { text: t('score.start') };
  if (isThrough) return { text: t(view.isStarted ? 'score.through.playing' : 'score.through.ready') };
  if (view.heardChord) {
    const root = pitchClass(view.heardChord.root + writtenShift(step.notes[0]));
    return { text: t('score.heardChord', { chord: shortName({ ...view.heardChord, root }, { key: musicalKey }) }), isWrong: true };
  }
  if (view.isUnclear) return { text: t('score.unclear') };
  if (view.wrong === null) return { text: t(isChord ? 'score.strum' : 'score.play') };
  return { text: octaveText(view.wrong, step.notes) ?? t('score.heardNote', heardNames(view.wrong + writtenShift(step.notes[0]))), isWrong: true };
}

/** What a bar is called: by its number, or in a song without a sheet, by its chords. */
function barNames(practice) {
  const { score, choice, steps, chords, musicalKey } = practice;
  if (!score.isSong) return ({ measure }) => choice.part.measures[measure].label;
  return ({ measure }) => chords.filter((_, i) => steps[i].measure === measure).map(({ chord }) => shortName(chord, { key: musicalKey })).join(' ');
}

/** After the last note: how it went, and the bars worth another try. */
function Result({ view, practice, onOther }) {
  const { score, steps, isThrough, follower, practiseFrom } = practice;
  const nameOf = barNames(practice);
  const total = steps.length;
  const right = total - view.missed.length;
  const bars = [...new Set(view.missed.map((index) => steps[index].measure))].sort((a, b) => a - b);
  return (
    <section className="score-result">
      {isThrough ? (
        <>
          <h2 className="score-mark" aria-label={t('score.through.mark', { mark: scoreOf(total, view.missed.length) })}>{scoreOf(total, view.missed.length)}<span>/100</span></h2>
          <p>{t('score.through.result', { right, total })}</p>
          {view.index < total - 1 && <p>{score.isSong ? t('score.song.stopped') : t('score.through.stopped', { bar: nameOf(steps[view.index]) })}</p>}
        </>
      ) : (
        <>
          <h2>{t('score.done')}</h2>
          <p>{t('score.result', { right, total })}</p>
        </>
      )}
      {bars.length > 0 && (
        <div className="score-retry">
          <h3>{t(score.isSong ? 'score.song.retry' : 'score.retry')}</h3>
          <div>{bars.map((bar) => steps.findIndex(({ measure }) => measure === bar)).map((index) => (
            <button key={index} type="button" className="pill is-quiet" aria-label={score.isSong ? undefined : t('score.bar', { bar: nameOf(steps[index]) })}
              onClick={() => practiseFrom(index)}>{nameOf(steps[index])}</button>
          ))}</div>
        </div>
      )}
      <div className="score-result-next">
        <button type="button" className="pill" onClick={follower.restart}>{t('score.replay')}</button>
        <button type="button" className="pill is-quiet" onClick={onOther}>{t(score.isSong ? 'score.song.back' : 'score.other')}</button>
      </div>
    </section>
  );
}

/** One of two: options are [value, label]. */
function TwoWay({ label, value, options, onChange }) {
  return (
    <div className="segmented" role="radiogroup" aria-label={label}>
      {options.map(([id, text]) => (
        <button key={String(id)} type="button" role="radio" aria-checked={value === id} onClick={() => value !== id && onChange(id)}>{text}</button>
      ))}
    </div>
  );
}

/** The sound reaches a follower while it is on the screen, and not while the app itself plays: it would hear its own example. */
function useListening(attach, follower, isDeaf) {
  const wasDeaf = useRef(false);
  useEffect(() => {
    if (isDeaf) { wasDeaf.current = true; return undefined; }
    const timer = wasDeaf.current ? setTimeout(() => attach(follower), ECHO_MS) : null;
    wasDeaf.current = false;
    if (timer === null) attach(follower);
    return () => { clearTimeout(timer); attach(null); };
  }, [attach, follower, isDeaf]);
}

/** Playing from one's own score: the note or chord to play now, the staff, and whether what is heard is right. */
export function ScorePractice({ practice, isListening, onChange, onOther }) {
  useLang();
  usePalette();
  const { score, choice, steps, follower, attach, isThrough, chooseThrough, chords, musicalKey } = practice;
  const { isSong = false } = score;
  const view = useSyncExternalStore(follower.subscribe, follower.get);
  const [isChordView, setChords] = useKeptFlag(VIEW_KEY);
  const isLine = playsLine(practice.instrument); // one note after another: of a song without a sheet, the root of each chord
  const isChords = !isLine && (isSong || isChordView); // chords are all that is known of a song without a sheet
  const [isEasy, setEasy] = useKeptFlag(EASY_KEY);
  const [open, setOpen] = useState(null); // 'menu' | 'game'
  const example = useExample(practice, { isChords, isEasy });
  const isAlong = isThrough && example.isOwnOff; // the other instruments play, the player plays with them
  useListening(attach, follower, open === 'game' || (example.isPlaying && !isAlong));
  const layout = useMemo(() => layoutStaff(choice.part, steps, choice.staff), [choice, steps]);
  const labels = useMemo(() => chordLabels(steps, chords, musicalKey), [steps, chords, musicalKey]);
  const index = Math.min(example.index ?? view.index, steps.length - 1);
  const step = steps[index];
  const { measures } = choice.part;
  const chord = isChords ? chordAt(chords, step.beat) : null; // where there is none, its note is shown
  const status = statusOf({ view, step, isListening, isThrough, musicalKey, isChord: Boolean(chord), example, isAlong });

  const goBack = () => {
    if (isSong) { follower.jump(Math.max(0, view.index - 1)); return; }
    const isAtStart = view.index === 0 || steps[view.index - 1].measure !== step.measure;
    const bar = isAtStart && view.index > 0 ? steps[view.index - 1].measure : step.measure;
    follower.jump(steps.findIndex(({ measure }) => measure === bar));
  };

  if (open === 'game') {
    return (
      <main className="learn-view score-view" id="view-learn" role="tabpanel" aria-labelledby="tab-learn">
        <h1 className="sr-only">{score.title}</h1>
        <NoteGame practice={practice} isListening={isListening} onNote={example.playNote} onClose={() => setOpen(null)} />
      </main>
    );
  }
  return (
    <main className="learn-view score-view" id="view-learn" role="tabpanel" aria-labelledby="tab-learn">
      <h1 className="sr-only">{score.title}</h1>
      {view.isDone ? <Result view={view} practice={practice} onOther={onOther} /> : (
        <>
          <section className="score-stage">
            <ScoreStage step={step} chord={chord} heard={example.isPlaying ? undefined : view.heard} practice={practice} isEasy={isEasy} />
            <p className="score-status" role="status" data-wrong={Boolean(status.isWrong)}>{status.text}</p>
            <div className="score-progress">
              <strong aria-hidden="true">{index + 1}<span>/{steps.length}</span></strong>
              <span className="sr-only">{t(isSong ? 'score.song.progress' : 'score.progress', { now: index + 1, total: steps.length })}</span>
              {isSong ? <p className="is-title">{score.title}</p> : <p>{t('score.bar', { bar: measures[step.measure].label })}</p>}
            </div>
          </section>
          {isSong ? <SongLane chords={chords} musicalKey={musicalKey} index={index} missed={view.missed} /> : <StaffStrip layout={layout} index={index} missed={view.missed} labels={labels} />}
        </>
      )}
      <div className="learn-controls">
        {!view.isDone && (
          <>
            {!isSong && !isLine && <TwoWay label={t('score.view')} value={isChords} onChange={setChords} options={[[false, t('score.view.notes')], [true, t('score.view.chords')]]} />}
            <button type="button" className="pill is-quiet score-listen" aria-pressed={example.isPlaying} onClick={() => (example.isPlaying ? example.stop() : example.play(view.index))}>{t(example.isPlaying ? 'score.example.stop' : 'score.example')}</button>
          </>
        )}
        <button type="button" className="pill is-quiet" aria-haspopup="dialog" onClick={() => setOpen('menu')}>{t('score.menu')}</button>
        {!view.isDone && (isThrough ? <button type="button" className="pill is-quiet" disabled={!view.isStarted} onClick={() => { example.stop(); follower.finish(); }}>{t('score.through.finish')}</button> : (
          <>
            <button type="button" className="pill is-quiet" disabled={example.isPlaying} onClick={goBack}>{t(isSong ? 'score.song.before' : 'score.back')}</button>
            <button type="button" className="pill is-quiet" disabled={example.isPlaying} onClick={follower.skip}>{t('score.skip')}</button>
          </>
        ))}
        <TwoWay label={t('score.mode')} value={isThrough} onChange={chooseThrough} options={[[false, t('score.mode.wait')], [true, t('score.mode.through')]]} />
      </div>
      {practice.isAsking && <WhoPlays practice={practice} />}
      {open === 'menu' && <ScoreMenu practice={practice} example={example} isEasy={isEasy} onEasy={setEasy} onGame={() => { example.stop(); setOpen('game'); }} onChange={onChange} onOther={onOther} onClose={() => setOpen((last) => (last === 'menu' ? null : last))} />}
    </main>
  );
}

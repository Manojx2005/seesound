import { useEffect, useMemo, useState, useSyncExternalStore } from 'react';
import { inkOn } from '../harmony/ink.js';
import { noteColor } from '../harmony/palette.js';
import { usePalette } from '../hooks/usePalette.js';
import { isBowed, STRINGED } from '../learn/instruments.js';
import { t, useLang } from '../ui/i18n/index.js';
import { createFollower } from './follower.js';
import { KEYS, makeGame, neckFrets, starsFor, streakOf } from './noteGame.js';
import { colourOf, heardNames, letterOf, syllableOf } from './noteNames.js';
import { placeWords } from './placeWords.js';
import { CLEFS, SPACE, clefHeight, layoutStaff, stemsOf } from './staffLayout.js';

const SHOWN_MS = 850; // the answer stays this long before the next question
const HINT_AFTER = 2; // wrong tries, then its place is shown
const STREAK = 3;
const NOTE_X = 100;
const WIDTH = 170;
const BLACK = [1, 3, 6, 8, 10];
const mod12 = (midi) => ((midi % 12) + 12) % 12;
const colourOfPitch = (midi) => ({ '--c': noteColor(mod12(midi)), '--on-c': inkOn(noteColor(mod12(midi))) });

/** One note on its staff: white while it is asked, in its colour once it is found. */
function Question({ layout, index, isFound }) {
  const { staves, columns, top, height } = layout;
  const column = columns[index];
  const { y } = staves.find((staff) => staff.index === column.notes[0].staff);
  const move = `translate(${NOTE_X - column.x} 0)`;
  return (
    <svg className="game-staff" viewBox={`0 ${top} ${WIDTH} ${height}`} role="img" aria-label={t('score.staff')}>
      {staves.map((staff) => (
        <g key={staff.index}>
          {[0, 1, 2, 3, 4].map((line) => <path key={line} className="staff-line" d={`M0 ${staff.y - line * SPACE}H${WIDTH}`} />)}
          <g className="staff-clef" transform={`translate(20 ${staff.y + clefHeight(staff)})`}>
            <path d={CLEFS[staff.sign].d} />
            {CLEFS[staff.sign].dots.map(([cx, cy]) => <circle key={`${cx}:${cy}`} cx={cx} cy={cy} r="2.2" />)}
          </g>
        </g>
      ))}
      <g transform={move} data-staff={y}>
        {stemsOf(column, staves).map(({ x, from, to }) => <path key={x} className="staff-stem" d={`M${x} ${from}V${to}`} />)}
        {column.notes.map((note) => (
          <g key={note.midi}>
            {note.ledgers.map((line) => <path key={line} className="staff-ledger" d={`M${column.x - 12} ${line}h24`} />)}
            {note.alter !== 0 && <text className="staff-accidental" x={column.x - 11} y={note.y + 5} textAnchor="end">{(note.alter > 0 ? '♯' : '♭').repeat(Math.abs(note.alter))}</text>}
            <ellipse cx={column.x} cy={note.y} rx="7" ry="5.2" transform={`rotate(-20 ${column.x} ${note.y})`} fill={isFound ? colourOf(note) : 'var(--ink)'} stroke="var(--ink)" />
          </g>
        ))}
      </g>
    </svg>
  );
}

/** state: 'right', 'wrong', 'hint' or undefined. */
function Spot({ midi, state, label, className = '', style, onTap }) {
  return (
    <button type="button" className={`game-spot ${className}`} data-state={state} aria-label={label} style={{ ...colourOfPitch(midi), ...style }} onClick={() => onTap(midi)}>
      <span>{state === 'right' || state === 'wrong' ? heardNames(midi).letter : ''}</span>
    </button>
  );
}

/** The last string on top, as a player looking down at a page of tablature sees them. */
function Neck({ instrument, stateOf, onTap }) {
  const { tuning, names } = STRINGED[instrument];
  const frets = neckFrets(instrument);
  return (
    <div className="game-neck" data-fretless={isBowed(instrument)} style={{ '--frets': frets }}>
      {tuning.map((_, i) => tuning.length - 1 - i).map((string) => (
        <div key={string} className="game-string" style={{ '--thick': `${1 + (tuning.length - 1 - string) * 0.45}px` }}>
          <span aria-hidden="true">{names?.[string] ?? tuning.length - string}</span>
          {Array.from({ length: frets + 1 }, (_, fret) => {
            const midi = tuning[string] + fret;
            const label = placeWords({ string, fret }, instrument).join(' ');
            return <Spot key={fret} midi={midi} state={stateOf(midi, `${string}:${fret}`)} label={label} onTap={() => onTap(midi, `${string}:${fret}`)} />;
          })}
        </div>
      ))}
      {!isBowed(instrument) && <div className="game-frets" aria-hidden="true"><span />{Array.from({ length: frets + 1 }, (_, fret) => <span key={fret}>{fret || ''}</span>)}</div>}
    </div>
  );
}

function Keys({ lowest, stateOf, onTap }) {
  let white = 0;
  return (
    <div className="game-keys">
      {Array.from({ length: KEYS }, (_, i) => {
        const midi = lowest + i;
        const isBlack = BLACK.includes(i % 12);
        const at = white;
        if (!isBlack) white += 1;
        return <Spot key={midi} midi={midi} className={isBlack ? 'is-black' : 'is-white'} state={stateOf(midi, String(midi))} label={t('score.game.key', { number: i + 1 })} style={{ '--at': at }} onTap={() => onTap(midi, String(midi))} />;
      })}
    </div>
  );
}

function GameResult({ right, total, onAgain, onClose }) {
  const stars = starsFor(right, total);
  return (
    <section className="score-result">
      <p className="game-stars" role="img" aria-label={t('score.game.stars', { stars })}>{[1, 2, 3].map((star) => <span key={star} data-on={star <= stars}>★</span>)}</p>
      <h2>{t('score.game.result', { right, total })}</h2>
      <div className="score-result-next">
        <button type="button" className="pill" onClick={onAgain}>{t('score.game.again')}</button>
        <button type="button" className="pill is-quiet" onClick={onClose}>{t('score.game.back')}</button>
      </div>
    </section>
  );
}

function messageOf({ isFound, note, wrong, heard }) {
  if (isFound) return `${letterOf(note)} · ${syllableOf(note)}`;
  if (wrong !== null) return t('score.game.wrong', heardNames(wrong));
  if (heard !== null) return t('score.heardNote', heardNames(heard));
  return t('score.game.how');
}

/** One round. Its questions are followed as a score is, so a note may be played as well as tapped. */
function Round({ practice, isListening, onNote, onAgain, onClose }) {
  const { steps, capo, instrument, choice, attach } = practice;
  const [{ questions, lowest }] = useState(() => makeGame(steps, { instrument, capo }));
  const [follower] = useState(() => createFollower(questions.map((note) => ({ notes: [note] }))));
  const view = useSyncExternalStore(follower.subscribe, follower.get);
  const layout = useMemo(() => layoutStaff(choice.part, questions.map((note, i) => ({ beat: i, measure: 0, notes: [note] })), choice.staff), [choice, questions]);
  const [shown, setShown] = useState(0); // the question on the screen: it stays a moment after its answer
  const [tapped, setTapped] = useState([]); // wrong ones, by question: [{ index, midi, key }]
  useEffect(() => { attach(follower); return () => attach(null); }, [attach, follower]);

  const reached = view.isDone ? questions.length : view.index;
  const isFound = reached > shown;
  useEffect(() => {
    if (!isFound) return undefined;
    const timer = setTimeout(() => setShown(reached), SHOWN_MS);
    return () => clearTimeout(timer);
  }, [isFound, reached]);

  const total = questions.length;
  const missed = new Set([...view.missed, ...tapped.map(({ index }) => index)]);
  if (shown >= total) return <GameResult right={total - missed.size} total={total} onAgain={onAgain} onClose={onClose} />;

  const note = questions[shown];
  const tries = tapped.filter(({ index }) => index === shown);
  const last = tries.at(-1) ?? null;
  const streak = streakOf(reached, missed);
  const onTap = (midi, key) => {
    if (isFound) return;
    if (!isListening) onNote(midi + (note.midi - note.at)); // with the microphone on, it would hear this as an answer
    if (midi === note.at) follower.jump(shown + 1);
    else setTapped([...tapped, { index: shown, midi, key }]);
  };
  const stateOf = (midi, key) => {
    if (midi === note.at) return isFound ? 'right' : tries.length >= HINT_AFTER ? 'hint' : undefined;
    return !isFound && last?.key === key ? 'wrong' : undefined;
  };
  return (
    <section className="score-game">
      <header>
        <h2>{t('score.game')}</h2>
        <p className="game-streak">{streak >= STREAK ? t('score.game.streak', { count: streak }) : ''}</p>
        <button type="button" className="pill is-quiet" onClick={onClose}>{t('score.game.stop')}</button>
      </header>
      <ol className="game-dots" aria-label={t('score.game.progress', { now: shown + 1, total })}>
        {questions.map((item, i) => <li key={i} data-now={i === shown} data-missed={missed.has(i)} style={i < reached ? { background: missed.has(i) ? 'var(--soft)' : colourOf(item) } : undefined} />)}
      </ol>
      <div className="game-ask">
        <Question layout={layout} index={shown} isFound={isFound} />
        <h3>{t('score.game.where')}</h3>
        <p role="status" data-found={isFound}>{messageOf({ isFound, note, wrong: last?.midi ?? null, heard: view.wrong === null ? null : view.wrong - (note.midi - note.at) })}</p>
      </div>
      {lowest === null ? <Neck instrument={instrument} stateOf={stateOf} onTap={onTap} /> : <Keys lowest={lowest} stateOf={stateOf} onTap={onTap} />}
    </section>
  );
}

/** Ten notes of the open score to find on the neck or the keys, by a tap or by playing them. */
export function NoteGame(props) {
  useLang();
  usePalette();
  const [round, setRound] = useState(0);
  return <Round key={round} {...props} onAgain={() => setRound(round + 1)} />;
}

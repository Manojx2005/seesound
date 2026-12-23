import { useCallback, useEffect, useRef, useState } from 'react';
import { useWakeLock } from '../../ar/useWakeLock.js';
import { Icon } from '../../ui/icons.jsx';
import { t, useLang } from '../../ui/i18n/index.js';
import { drawScene, growTrail } from './drawScene.js';
import { LIVES, newGame, stepGame } from './rules.js';
import { useVoice, voiceError } from './useVoice.js';

const BEST = 'seesound.glider.best';
const WAITING_Y = 0.25; // below the start button
const KEY_STEP = 0.06;
const MAX_SCALE = 2;

function readBest() {
  try {
    return Number(localStorage.getItem(BEST)) || 0;
  } catch {
    return 0; // no storage: this visit's best only
  }
}

function saveBest(score) {
  try {
    localStorage.setItem(BEST, String(score));
  } catch {
    // Private mode: the best score lasts until the page closes.
  }
}

/** The glider sits a quarter of the way in, and never far from the left on a wide screen. */
const startX = (aspect) => Math.min(0.27 * aspect, 0.42);

const viewOf = () => ({ width: globalThis.innerWidth || 1, height: globalThis.innerHeight || 1 });

/** Fits the canvas to the window, sharp on dense screens. */
function fitCanvas(canvas, view) {
  const scale = Math.min(MAX_SCALE, globalThis.devicePixelRatio || 1);
  const [width, height] = [Math.round(view.width * scale), Math.round(view.height * scale)];
  if (canvas.width !== width || canvas.height !== height) Object.assign(canvas, { width, height });
  return scale;
}

/**
 * Voice glider: a high voice flies up, a low voice flies down.
 * phase: 'ready' | 'opening' | 'say' (learning the voice) | 'play' | 'paused' | 'over'
 */
export function Glider({ homeHref }) {
  useLang();
  const canvas = useRef(null);
  const world = useRef(null);
  const keys = useRef(null); // where the arrow keys point, for playing without a voice
  const { voice, open, close } = useVoice();
  const [phase, setPhase] = useState('ready');
  const [score, setScore] = useState(0);
  const [lives, setLives] = useState(LIVES);
  const [best, setBest] = useState(readBest);
  const [error, setError] = useState(null);
  useWakeLock(phase === 'say' || phase === 'play');

  const reset = useCallback(() => {
    const { width, height } = viewOf();
    world.current = { game: newGame(startX(width / height)), trail: [] };
    setScore(0);
    setLives(LIVES);
  }, []);

  const begin = async ({ isNew }) => {
    setError(null);
    setPhase('opening');
    try {
      if (!await open()) return;
    } catch (cause) {
      setError(voiceError(cause));
      setPhase(isNew ? 'ready' : 'paused');
      return;
    }
    if (isNew) { keys.current = null; reset(); }
    setPhase(voice.current.centre === null ? 'say' : 'play');
  };

  const again = () => { keys.current = null; reset(); setPhase('play'); };

  // One loop draws every phase; only 'say' and 'play' move.
  useEffect(() => {
    let frame = 0;
    let last = performance.now();
    if (!world.current) reset();
    const tick = (now) => {
      frame = requestAnimationFrame(tick);
      const seconds = Math.max(0, (now - last) / 1000);
      last = now;
      const view = viewOf();
      const aspect = view.width / view.height;
      const { height, midi, centre } = voice.current;
      if (phase === 'say' && centre !== null) setPhase('play');
      if (phase === 'play') {
        const before = world.current.game;
        const game = stepGame({ ...before, x: startX(aspect) }, { seconds, height: height ?? keys.current, aspect });
        world.current = { game, trail: growTrail(world.current.trail, { travelled: game.travelled, y: game.y, midi }) };
        if (game.score !== before.score) setScore(game.score);
        if (game.lives !== before.lives) setLives(game.lives);
        if (game.isOver) {
          if (game.score > readBest()) saveBest(game.score); // at once: the page may be closed next
          setPhase('over');
        }
      }
      const ctx = canvas.current?.getContext('2d');
      const { game } = world.current;
      const isWaiting = game.travelled === 0 && phase !== 'say' && phase !== 'play';
      if (ctx) drawScene(ctx, view, isWaiting ? { ...game, x: startX(aspect), y: WAITING_Y } : game, world.current.trail, fitCanvas(canvas.current, view));
    };
    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
  }, [phase, reset, voice]);

  const isNewBest = phase === 'over' && score > best;
  const leaveScore = useCallback(() => {
    setBest((old) => Math.max(old, score));
  }, [score]);

  // Leaving the page lets go of the microphone; the game waits where it was.
  useEffect(() => {
    const onHide = () => {
      if (document.visibilityState !== 'hidden') return;
      close();
      setPhase((now) => (now === 'play' || now === 'say' || now === 'opening' ? 'paused' : now));
    };
    document.addEventListener('visibilitychange', onHide);
    return () => document.removeEventListener('visibilitychange', onHide);
  }, [close]);

  useEffect(() => {
    const onKey = (event) => {
      const move = { ArrowUp: KEY_STEP, ArrowDown: -KEY_STEP }[event.key];
      if (!move) return;
      event.preventDefault();
      keys.current = Math.max(0, Math.min(1, (keys.current ?? 0.5) + move));
      setPhase((now) => (now === 'say' ? 'play' : now));
    };
    globalThis.addEventListener('keydown', onKey);
    return () => globalThis.removeEventListener('keydown', onKey);
  }, []);

  const isCovered = phase === 'ready' || phase === 'opening' || phase === 'paused' || phase === 'over';
  return (
    <main className="glider" data-phase={phase}>
      <canvas ref={canvas} aria-hidden="true" />
      <p className="glider-score" aria-label={t('glider.score', { score })}>{!isCovered && score}</p>
      {!isCovered && (
        <p className="glider-lives" role="img" aria-label={t('glider.lives', { lives })}>
          {Array.from({ length: LIVES }, (_, i) => <span key={i} data-left={i < lives}><Icon name="heart" size={22} /></span>)}
        </p>
      )}
      <a className="glider-exit" href={homeHref} aria-label={t('glider.exit')}><Icon name="close" size={22} /></a>
      {phase === 'say' && <p className="glider-say" role="status">{t('glider.say')}</p>}
      {phase === 'play' && score === 0 && <p className="glider-hint">{t('glider.how')}</p>}
      {(phase === 'ready' || phase === 'opening' || phase === 'paused') && (
        <section className="glider-card">
          <h1>{t('glider.title')}</h1>
          <p>{t('glider.how')}</p>
          {error && <p className="glider-error" role="alert">{t(error)}</p>}
          <button type="button" disabled={phase === 'opening'} onClick={() => begin({ isNew: phase !== 'paused' })}>{t(phase === 'paused' ? 'glider.resume' : 'glider.start')}</button>
        </section>
      )}
      {phase === 'over' && (
        <section className="glider-card" role="status">
          <p className="glider-final" aria-label={t('glider.score', { score })}>{score}</p>
          <p>{isNewBest ? t('glider.newBest') : t('glider.best', { score: best })}</p>
          <button type="button" autoFocus onClick={() => { leaveScore(); if (voice.current.centre === null) begin({ isNew: true }); else again(); }}>{t('glider.again')}</button>
        </section>
      )}
    </main>
  );
}

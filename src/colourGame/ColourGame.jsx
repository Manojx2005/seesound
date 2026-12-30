import { useEffect, useId, useLayoutEffect, useRef, useState } from 'react';
import { inkOn } from '../harmony/ink.js';
import { setPalette } from '../harmony/palette.js';
import { createExample } from '../score/example.js';
import { t, useLang } from '../ui/i18n/index.js';
import { Icon } from '../ui/icons.jsx';
import { canShareFile, saveFile, shareFile } from '../ui/shareFile.js';
import { askingOrder, NOTES, paletteOf, SWATCHES, TUNE, TUNE_BEATS } from './game.js';
import { drawPicture } from './picture.js';
import './colourGame.css';

const FIRST_MS = 350; // the page is seen before the first note is heard
const NEXT_MS = 420; // the tapped colour is seen before the next note
const TEMPO = 116;
const SOUND = 'piano';

function useSound() {
  const [example] = useState(createExample);
  useEffect(() => () => example.close(), [example]);
  return example;
}

/** One note, twelve colours. Tapping one answers and goes on. */
function Question({ order, picked, onPick, onBack, sound }) {
  const [tapped, setTapped] = useState(null);
  const count = picked.length;
  const { midi } = NOTES[order[count]];
  useEffect(() => {
    const timer = setTimeout(() => sound.sound(SOUND, midi), count ? 0 : FIRST_MS);
    return () => clearTimeout(timer);
  }, [sound, midi, count]);
  useEffect(() => {
    if (tapped === null) return undefined;
    const timer = setTimeout(() => { setTapped(null); onPick(tapped); }, NEXT_MS);
    return () => clearTimeout(timer);
  }, [tapped, onPick]);
  return (
    <>
      <p className="colour-how">{t('colourGame.how')}</p>
      <div className="colour-swatches" data-answered={tapped !== null}>
        {SWATCHES.map(({ name, color }) => (
          <button key={name} type="button" aria-label={t(`colourGame.${name}`)} aria-pressed={tapped === color} style={{ '--c': color }} onClick={() => { if (tapped === null) setTapped(color); }} />
        ))}
      </div>
      <div className="colour-actions">
        <button type="button" className="pill is-quiet" disabled={!count || tapped !== null} onClick={onBack}>{t('colourGame.back')}</button>
        <button type="button" className="pill" onClick={() => sound.sound(SOUND, midi)}>{t('colourGame.again')}</button>
      </div>
      <p className="sr-only" role="status">{t('colourGame.count', { n: count + 1, all: NOTES.length })}</p>
    </>
  );
}

/** What came out: a bar for each note, which sounds when it is pressed. */
function Result({ colors, sound, onUse, onReplay }) {
  const [playing, setPlaying] = useState(null); // the step of the tune that sounds
  const [isFailed, setFailed] = useState(false);
  const isPlaying = playing !== null;
  const stop = () => { sound.stop(); setPlaying(null); };
  const listen = () => {
    if (isPlaying) { stop(); return; }
    setPlaying(0);
    sound.play({
      events: TUNE.map(({ note, beat, beats }) => ({ beat, beats, midis: [NOTES[note].midi], sound: SOUND })),
      marks: TUNE.map(({ beat }) => beat), from: 0, to: TUNE_BEATS, speed: TEMPO, onStep: setPlaying, onEnd: () => setPlaying(null),
    });
  };
  const keep = async () => {
    setFailed(false);
    try {
      const file = await drawPicture(colors, t('colourGame.result'));
      if (!canShareFile(file) || await shareFile(file) === 'failed') saveFile(file);
    } catch { setFailed(true); }
  };
  return (
    <>
      <div className="colour-bars">
        {NOTES.map(({ letter, midi }, i) => (
          <button key={letter} type="button" data-on={isPlaying && TUNE[playing].note === i} style={{ '--c': colors[i], '--on-c': inkOn(colors[i]), '--i': i }} onClick={() => { stop(); sound.sound(SOUND, midi); }}>{letter}</button>
        ))}
      </div>
      {isFailed && <p className="colour-failed" role="alert">{t('colourGame.failed')}</p>}
      <div className="colour-actions is-result">
        <button type="button" className="pill" onClick={onUse}>{t('colourGame.use')}</button>
        <button type="button" className="pill is-quiet" onClick={listen}>{t(isPlaying ? 'colourGame.stop' : 'colourGame.tune')}</button>
        <button type="button" className="pill is-quiet" onClick={keep}>{t('colourGame.save')}</button>
        <button type="button" className="text-button" onClick={() => { stop(); onReplay(); }}>{t('colourGame.replay')}</button>
      </div>
    </>
  );
}

/** Seven notes, a colour for each, and the app in those colours. Nothing changes until "Use my colours". */
export function ColourGame({ onClose }) {
  useLang();
  const id = useId();
  const dialog = useRef(null);
  const sound = useSound();
  const [order, setOrder] = useState(() => askingOrder());
  const [picked, setPicked] = useState([]); // colours, in the order the notes were asked
  const isDone = picked.length === NOTES.length;
  useLayoutEffect(() => {
    const node = dialog.current;
    if (node.showModal) node.showModal(); else node.setAttribute('open', '');
    return () => node.close?.();
  }, []);
  const [pick] = useState(() => (color) => setPicked((all) => [...all, color]));
  const colors = NOTES.map((_, i) => picked[order.indexOf(i)]);
  const use = () => { setPalette(paletteOf(colors)); onClose(); };
  const replay = () => { setOrder(askingOrder()); setPicked([]); };
  return (
    <dialog ref={dialog} className="colour-game" aria-labelledby={id} onCancel={(event) => { event.preventDefault(); onClose(); }}>
      <header>
        <div className="colour-dots" aria-hidden="true">{NOTES.map(({ letter }, i) => <span key={letter} style={picked[i] ? { background: picked[i] } : undefined} />)}</div>
        <button type="button" className="icon-button" aria-label={t('sheet.close')} onClick={onClose}><Icon name="close" /></button>
      </header>
      <h2 id={id}>{t(isDone ? 'colourGame.result' : 'colourGame.ask')}</h2>
      {isDone ? <Result colors={colors} sound={sound} onUse={use} onReplay={replay} />
        : <Question order={order} picked={picked} sound={sound} onPick={pick} onBack={() => setPicked((all) => all.slice(0, -1))} />}
    </dialog>
  );
}

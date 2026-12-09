import { useEffect } from 'react';
import { Aura } from './components/Aura.jsx';
import { Controls } from './components/Controls.jsx';
import { BeatPulse, HarmonyCard, useBeatFlashSetting } from './components/Harmony.jsx';
import { JapanCard } from './components/JapanCard.jsx';
import { LibraryPanel } from './components/LibraryPanel.jsx';
import { DeepNote, GenreList, Meters } from './components/Scores.jsx';
import { Lyrics, SongCard, SongControls } from './components/SongCard.jsx';
import { Stage } from './components/Stage.jsx';
import { SoundInspector } from './components/inspector/SoundInspector.jsx';
import { useGenreListener } from './hooks/useGenreListener.js';
import { useSoundLens } from './hooks/useSoundLens.js';
import { useLibrary } from './hooks/useLibrary.js';
import { useSongId } from './hooks/useSongId.js';
import { applySong } from './ui/display.js';

function footText(model, display) {
  const parts = [`Quick genres: AST (AudioSet)${model.runtime ? ` on ${model.runtime}` : ''}`];
  if (display?.ms) parts.push(`${Math.round(display.ms)} ms`);
  if (display?.deepMs) parts.push(`detailed styles: MAEST (Discogs) ${Math.round(display.deepMs)} ms`);
  parts.push('models run in your browser');
  return parts.join(' · ');
}

export default function App() {
  const lens = useSoundLens();
  const listener = useGenreListener(lens.onChunk);
  const {
    model, deepStatus, styleStatus, session, harmony, level, player, inputs, inputId, chooseInput, startMicrophone, startFile, stop,
  } = listener;
  const isActive = ['starting', 'listening', 'silent'].includes(session.status);
  const isListening = session.status === 'listening' || session.status === 'silent';
  const library = useLibrary();
  const [isFlashOn, setFlash] = useBeatFlashSetting();
  const songId = useSongId({
    getClip: listener.getClip, isListening, sessionKey: listener.sessionKey, library, file: listener.currentFile, player,
  });
  const match = songId.match; // only confirmed matches (a first hit is double-checked first)
  const display = applySong(listener.display, match);
  const { setSongKnown } = listener;

  useEffect(() => { setSongKnown(Boolean(match)); }, [match, setSongKnown]);
  useEffect(() => {
    if (session.status === 'stopped') lens.finishLive();
  }, [session.status, lens.finishLive]);
  useEffect(() => {
    if (!player) return undefined;
    player.addEventListener('ended', lens.finishLive);
    player.addEventListener('play', lens.replayLive);
    return () => {
      player.removeEventListener('ended', lens.finishLive);
      player.removeEventListener('play', lens.replayLive);
    };
  }, [player, lens.finishLive, lens.replayLive]);

  return (
    <>
      <Aura families={display?.aura} />
      {isListening && isFlashOn && <BeatPulse beat={harmony.beats.at(-1) ?? null} />}

      <header className="top">
        <div className="brand">SeeSound</div>
        <div className="phase">Prototype 0 · genre listening</div>
      </header>

      <main className="layout">
        <Stage model={model} session={session} shown={display?.headline ?? null}>
          {match && <SongCard match={match} />}
          {match && <Lyrics match={match} lyrics={songId.lyrics} color={display?.headline?.color} />}
        </Stage>

        <aside className="panel" aria-label="Controls and scores">
          <Controls
            isReady={model.status !== 'error'}
            isActive={isActive}
            player={player}
            inputs={inputs}
            inputId={inputId}
            onChooseInput={chooseInput}
            onMicrophone={() => { lens.stopReference(); startMicrophone(); }}
            onFile={(file) => { lens.stopReference(); startFile(file); }}
            onStop={stop}
          />
          <SoundInspector lens={lens} stopLive={stop} />
          <a className="btn lens-lab-link" href={import.meta.env.BASE_URL + 'sound-lab.html'}>Review lab</a>
          <Meters level={level} gainDb={display?.gainDb ?? 0} isBoosted={display?.isBoosted ?? false} music={display?.music} />
          <HarmonyCard harmony={harmony} isListening={isListening} isFlashOn={isFlashOn} onFlashChange={setFlash} />
          <SongControls songId={songId} isListening={isListening} />
          <LibraryPanel library={library} />
          <GenreList rows={display?.rows} isDetailed={display?.hasDeep} />
          <DeepNote status={deepStatus} />
          <JapanCard japanese={display?.japanese ?? null} isJapanese={display?.isJapanese ?? false} status={styleStatus} />
          <p className="foot">{footText(model, display)}</p>
        </aside>
      </main>
    </>
  );
}

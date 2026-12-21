import { useEffect } from 'react';
import { Aura } from './components/Aura.jsx';
import { Controls } from './components/Controls.jsx';
import { BeatPulse, HarmonyCard, useBeatFlashSetting } from './components/Harmony.jsx';
import { InstrumentList } from './components/Instruments.jsx';
import { JapanCard } from './components/JapanCard.jsx';
import { LibraryPanel } from './components/LibraryPanel.jsx';
import { DeepNote, GenreList, Meters } from './components/Scores.jsx';
import { Lyrics, SongCard, SongControls } from './components/SongCard.jsx';
import { Stage } from './components/Stage.jsx';
import { SoundInspector } from './components/inspector/SoundInspector.jsx';
import { SoundSummary } from './components/inspector/SoundSummary.jsx';
import { DemoSongButton } from './components/DemoSong.jsx';
import { LiveStage } from './visual/LiveStage.jsx';
import { FileAnalysis } from './components/inspector/FileAnalysis.jsx';
import { AppHeader } from './components/nav/AppHeader.jsx';
import { useHashTab } from './components/nav/useHashTab.js';
import { useGenreListener } from './hooks/useGenreListener.js';
import { useSoundLens } from './hooks/useSoundLens.js';
import { useFileAnalysis, useFileBeat } from './hooks/useFileAnalysis.js';
import { useLibrary } from './hooks/useLibrary.js';
import { useSongId } from './hooks/useSongId.js';
import { applySong } from './ui/display.js';
import { statusLine } from './ui/copy.js';
import { t, useLang } from './ui/i18n/index.js';
import { PlayAlong } from './learn/PlayAlong.jsx';
import { useChordChart } from './learn/useChordChart.js';
import { ChordBloom } from './visual/ChordLight.jsx';

const TABS = ['listen', 'details', 'learn', 'songs'];
const LIVE = new Set(['listening', 'silent']);

function footText(model, display) {
  const parts = [t('foot.quick', { runtime: model.runtime })];
  if (display?.ms) parts.push(`${Math.round(display.ms)} ms`);
  if (display?.deepMs) parts.push(t('foot.deep', { ms: Math.round(display.deepMs) }));
  parts.push(t('foot.local'));
  return parts.join(' · ');
}

/** Always visible under the header: start/stop audio from any tab, with a one-line status. */
function SourceBar({ model, session, showStatus, children }) {
  const status = statusLine(model, session);
  return (
    <section className="source-bar" aria-label={t('source.label')}>
      <div className="source-inner">
        {children}
        {showStatus && <p className="source-status status" data-tone={status.tone} role="status">{status.text}</p>}
      </div>
    </section>
  );
}

export default function App() {
  useLang();
  const [tab, setTab] = useHashTab(TABS);
  const lens = useSoundLens();
  const listener = useGenreListener(lens.onChunk);
  const {
    model, deepStatus, styleStatus, session, harmony, level, player, inputs, inputId, chooseInput, startMicrophone, startFile, stop,
  } = listener;
  const isActive = ['starting', 'listening', 'silent'].includes(session.status);
  const isListening = LIVE.has(session.status);
  const library = useLibrary();
  const [isFlashOn, setFlash] = useBeatFlashSetting();
  const fileAnalysis = useFileAnalysis(listener.currentFile);
  const chordChart = useChordChart(listener.currentFile);
  const fileBeats = fileAnalysis.results.beats?.beats;
  const fileBeat = useFileBeat(player, fileBeats, harmony, isListening && isFlashOn);
  const songId = useSongId({
    getClip: listener.getClip, isListening, sessionKey: listener.sessionKey, library, file: listener.currentFile, player,
    changes: harmony.changes,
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

  const tabs = [
    // Experience · Understand · Learn. The ids (URL hashes) keep their old names so existing links still work.
    { id: 'listen', label: t('nav.listen') },
    { id: 'details', label: t('nav.details') },
    { id: 'learn', label: t('nav.learn') },
    { id: 'songs', label: t('nav.songs'), badge: library.songs.length > 0 ? String(library.songs.length) : null },
  ];

  return (
    <>
      <Aura families={display?.aura} />
      {isListening && isFlashOn && <ChordBloom change={harmony.changes.at(-1) ?? null} />}
      {isListening && isFlashOn && <BeatPulse beat={fileBeats?.length ? fileBeat : harmony.beats.at(-1) ?? null} />}

      <AppHeader tabs={tabs} current={tab} onChange={setTab} labHref={import.meta.env.BASE_URL + 'sound-lab.html'} arHref={import.meta.env.BASE_URL + 'ar.html'} />

      <SourceBar model={model} session={session} showStatus={tab !== 'listen'}>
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
      </SourceBar>

      {tab === 'listen' && (
        <main className="layout" id="view-listen" role="tabpanel" aria-labelledby="tab-listen">
          <div className="experience-hero" data-show-mode>
            <Stage model={model} session={session} shown={display?.headline ?? null}>
              {!isActive && <DemoSongButton isReady={model.status !== 'error'} onFile={(file) => { lens.stopReference(); startFile(file); }} />}
              {match && <SongCard match={match} />}
              {match && <Lyrics match={match} lyrics={songId.lyrics} color={display?.headline?.color} />}
            </Stage>
            <LiveStage harmony={harmony} level={level} isListening={isListening} />
          </div>
          <div className="panel-stack">
            <section className="panel" aria-label={t('meter.input')}>
              <Meters level={level} gainDb={display?.gainDb ?? 0} isBoosted={display?.isBoosted ?? false} music={display?.music} />
              <HarmonyCard harmony={harmony} isListening={isListening} isFlashOn={isFlashOn} onFlashChange={setFlash} />
            </section>
            <section className="panel" aria-label={t('instruments.title')}>
              <InstrumentList instruments={display?.instruments ?? null} />
            </section>
            <section className="panel" aria-label={display?.hasDeep ? t('genres.titleStyles') : t('genres.title')}>
              <GenreList rows={display?.rows} isDetailed={display?.hasDeep} />
              <DeepNote status={deepStatus} />
            </section>
            <section className="panel">
              <JapanCard japanese={display?.japanese ?? null} isJapanese={display?.isJapanese ?? false} status={styleStatus} />
            </section>
            <p className="foot">{footText(model, display)}</p>
          </div>
        </main>
      )}

      {tab === 'learn' && <PlayAlong harmony={harmony} isListening={isListening} chart={chordChart} player={player}
        match={match} lyrics={songId.lyrics} fileName={listener.currentFile?.name}
        libraryMatch={songId.libraryMatch} songSequence={songId.songSequence} progressionError={songId.progressionError} />}

      {tab === 'details' && (
        <main className="details-view" id="view-details" role="tabpanel" aria-labelledby="tab-details">
          <SoundSummary store={lens.store} />
          {listener.currentFile && <FileAnalysis analysis={fileAnalysis} player={player} />}
          <SoundInspector inline overview startReviewing={false} lens={lens} stopLive={stop} />
        </main>
      )}

      {tab === 'songs' && (
        <main className="songs-view" id="view-songs" role="tabpanel" aria-labelledby="tab-songs">
          {match && <section className="panel song-now"><SongCard match={match} /></section>}
          <section className="panel"><SongControls songId={songId} isListening={isListening} /></section>
          <section className="panel"><LibraryPanel library={library} /></section>
        </main>
      )}
    </>
  );
}

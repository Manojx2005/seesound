import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useWakeLock } from './ar/useWakeLock.js';
import { ColourGame } from './colourGame/ColourGame.jsx';
import { ColoursSheet } from './components/ColoursSheet.jsx';
import { Controls, DockStatus, LoadProgress } from './components/Controls.jsx';
import { BeatPulse, useBeatFlashSetting } from './components/Harmony.jsx';
import { HeardSheet } from './components/HeardSheet.jsx';
import { LibraryPanel, coverOf } from './components/LibraryPanel.jsx';
import { PhoneSheet } from './components/PhoneSheet.jsx';
import { SettingsSheet } from './components/SettingsSheet.jsx';
import { LyricLine, NowPlaying, SongNameSheet } from './components/SongCard.jsx';
import { Stage } from './components/Stage.jsx';
import { StartScreen } from './components/StartScreen.jsx';
import { DetailsSheet } from './components/explore/DetailsSheet.jsx';
import { Explore } from './components/explore/Explore.jsx';
import { AppHeader, TABS, TabBar } from './components/nav/AppHeader.jsx';
import { useHashTab } from './components/nav/useHashTab.js';
import { LivePoster } from './heard/LivePoster.jsx';
import { useHeardSongs } from './heard/useHeardSongs.js';
import { useGenreListener } from './hooks/useGenreListener.js';
import { useSoundLens } from './hooks/useSoundLens.js';
import { useFileAnalysis, useFileBeat } from './hooks/useFileAnalysis.js';
import { useLibrary } from './hooks/useLibrary.js';
import { usePalette } from './hooks/usePalette.js';
import { useSavedSong } from './hooks/useSavedSong.js';
import { useSongId } from './hooks/useSongId.js';
import { applySong } from './ui/display.js';
import { t, useLang } from './ui/i18n/index.js';
import { PlayAlong, fileMoment } from './learn/PlayAlong.jsx';
import { SavedSongBar } from './learn/SavedSongBar.jsx';
import { predictNext } from './learn/predict.js';
import { useChordChart } from './learn/useChordChart.js';
import { createExample } from './score/example.js';
import { ScorePractice } from './score/ScorePractice.jsx';
import { readInstrument } from './learn/ChordDiagram.jsx';
import { STRINGED } from './learn/instruments.js';
import { ScoreSheet } from './score/ScoreSheet.jsx';
import { songScore } from './score/songScore.js';
import { useScorePractice } from './score/useScorePractice.js';
import { newOwnId, ownScore } from './score/keptScores.js';
import { emptyDraft } from './score/write/draft.js';
import { SheetWriter } from './score/write/SheetWriter.jsx';
import { LiveStage } from './visual/LiveStage.jsx';
import { PageRibbons } from './visual/PageRibbons.jsx';
import { StyleGlow } from './visual/StyleGlow.jsx';
import { createMelodyStore } from './visual/melodyStore.js';

const LIVE = new Set(['listening', 'silent']);
const AR_HREF = import.meta.env.BASE_URL + 'ar.html';
const GAME_HREF = import.meta.env.BASE_URL + 'glider.html';
const LAB_HREF = import.meta.env.BASE_URL + 'sound-lab.html';

/** A saved song named the way its file was, so its lyrics can be found the same way. */
const savedFileName = ({ artist, title }) => (artist ? `${artist} - ${title}` : title);

/** The chord coming next: read from the file's chart when there is one, otherwise predicted from what repeated. */
function nextChord({ harmony, chart, player, songSequence }) {
  if (player && chart.status === 'ready' && chart.chart.segments.length) return fileMoment(chart.chart, player.currentTime).next;
  return harmony.changes.length ? predictNext(harmony.changes, harmony.key, { songSequence }) : null;
}

export default function App() {
  useLang();
  usePalette(); // every page shows note colours
  const [tab, setTab] = useHashTab(TABS);
  const lens = useSoundLens();
  const [melodyStore] = useState(createMelodyStore);
  const practice = useScorePractice();
  const { onChunk: showToLens } = lens;
  const { push: checkScore } = practice;
  const onChunk = useCallback((chunk, meta) => {
    melodyStore.push(chunk, meta); // first: the lens takes the samples with it to its worker
    checkScore(chunk, meta);
    showToLens(chunk, meta);
  }, [melodyStore, checkScore, showToLens]);
  const listener = useGenreListener(onChunk);
  const {
    model, styleStatus, session, harmony, levelStore, player, inputs, inputId, chooseInput, startMicrophone, startDevice, startFile, stop,
  } = listener;
  const isActive = ['starting', 'listening', 'silent'].includes(session.status);
  const isListening = LIVE.has(session.status);
  useWakeLock(isListening); // a phone left on a table keeps showing the music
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
  const [sheet, setSheet] = useState(null); // { id: 'settings' | 'colours' | 'heard' | 'details' | 'name', group? }
  const closeSheet = () => setSheet(null);
  const playColours = () => {
    if (isActive) stop(); // the game's notes would be heard as music
    const sound = createExample();
    sound.wake();
    setSheet({ id: 'colourGame', sound });
  };
  const [writing, setWriting] = useState(null); // the sheet being written: { id, draft }
  const page = useRef(null); // as it is now, for coming back to it from another tab
  const { saved, open: openSaved, close: closeSaved } = useSavedSong(library.loadChart);
  const match = songId.match; // only confirmed matches (a first hit is double-checked first)
  const display = applySong(listener.display, match);
  const ownSong = match ? library.songs.find(({ id }) => id === match.libraryId) : undefined;
  const heard = useHeardSongs({
    session, sessionKey: listener.sessionKey, harmony, levelStore, music: display?.music, file: listener.currentFile, chart: chordChart.chart, match, ownSong,
  });
  useEffect(() => {
    if (session.status === 'stopped' || session.status === 'idle') lens.finishLive();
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

  const isStarting = tab === 'listen' && session.status === 'idle';
  const isSongPractised = Boolean(practice.score?.isSong);
  const listenMic = () => {
    if (!isSongPractised) closeSaved(); // a saved song is gone back to after its practice
    lens.stopReference();
    startMicrophone();
  };
  const listenDevice = () => { closeSaved(); lens.stopReference(); startDevice(); };
  const openFile = (file) => { closeSaved(); lens.stopReference(); startFile(file); };
  const openScore = (score) => { closeSaved(); setWriting(null); practice.open(score); setSheet(null); };
  /** own: a sheet written before, { id, draft }, or null for a new one. */
  const writeSheet = (own) => {
    if (isActive) stop(); // the dock with its stop button is hidden there
    closeSaved();
    setSheet(null);
    page.current = null;
    setWriting(own ?? { id: newOwnId(), draft: emptyDraft('', STRINGED[readInstrument()]?.clef === 'F' ? 'F' : 'G') });
  };
  const keepPage = useCallback((draft) => { page.current = draft; }, []);
  /** Back to where writing began. Practice behind it goes on with the sheet as it is now, never with an older one. */
  const stopWriting = () => {
    const draft = page.current;
    if (practice.score?.own?.id === writing.id && draft) {
      if (draft.items.some(({ notes }) => notes.length)) practice.open(ownScore(writing.id, draft));
      else practice.close();
    }
    setWriting(null);
  };
  const openRecording = (file) => { setWriting(null); practice.close(); setSheet(null); openFile(file); };
  /** The chords of a song, practised without a sheet. The song stays open behind it. */
  const practiseSong = (chart) => {
    const file = listener.currentFile?.name.replace(/\.[^.]+$/, '');
    const score = songScore(chart, saved?.song.title ?? match?.song?.title ?? file ?? t('score.song.heard'));
    if (!score) return;
    if (player) stop(); // it would be heard as the player's own
    practice.open(score);
  };
  /** The home screen has no controls for sound, so going there ends it. */
  const goHome = () => { closeSaved(); lens.stopReference(); listener.reset(); setTab('listen'); };
  const learnSong = async (song) => {
    practice.close();
    setWriting(null);
    if (isListening && match?.libraryId === song.id) { setTab('learn'); return; } // already playing: follow it live
    if (!(await openSaved(song))) return;
    if (isActive) stop();
    setTab('learn');
  };
  // Harmony changes on every beat; between beats the next chord stays the same.
  const next = useMemo(
    () => (tab === 'listen' && isListening ? nextChord({ harmony, chart: chordChart, player, songSequence: songId.songSequence }) : null),
    [tab, isListening, harmony, chordChart, player, songId.songSequence],
  );

  const isWriting = tab === 'learn' && Boolean(writing);
  const isSavedShown = tab === 'learn' && Boolean(saved) && !practice.score && !writing;

  return (
    <div className="app" data-show-mode>
      <PageRibbons harmony={harmony} levelStore={levelStore} melodyStore={melodyStore} isListening={isListening} view={isStarting ? 'start' : tab} />
      {tab === 'listen' && !isStarting && <StyleGlow likely={isListening ? display?.glow : null} />}
      {isListening && isFlashOn && <BeatPulse beat={fileBeats?.length ? fileBeat : harmony.beats.at(-1) ?? null} />}

      <AppHeader arHref={AR_HREF} gameHref={GAME_HREF} onHome={goHome} onColours={() => setSheet({ id: 'colours' })} onSettings={() => setSheet({ id: 'settings' })}>
        <TabBar tabs={TABS.map((id) => ({ id, label: t('nav.' + id) }))} current={tab} onChange={setTab} />
      </AppHeader>

      {isStarting && (
        <main id="view-listen" role="tabpanel" aria-labelledby="tab-listen">
          <StartScreen model={model} session={session} isReady arHref={AR_HREF} gameHref={GAME_HREF} onMicrophone={listenMic} onDevice={listenDevice} onFile={openFile} onPhone={() => setSheet({ id: 'phone' })} />
        </main>
      )}

      {tab === 'listen' && !isStarting && (
        <main id="view-listen" role="tabpanel" aria-labelledby="tab-listen">
          <LiveStage harmony={harmony} next={next} isListening={isListening} poster={<LivePoster heard={heard} />}>
            {match && <LyricLine match={match} lyrics={songId.lyrics} />}
            <Stage session={session} shown={display?.headline ?? null} store={lens.store} match={match} onMore={() => setSheet({ id: 'heard' })} />
          </LiveStage>
        </main>
      )}

      {tab === 'details' && (
        <main id="view-details" role="tabpanel" aria-labelledby="tab-details">
          <Explore store={lens.store} instruments={display?.instruments ?? null} harmony={harmony} onOpen={(group) => setSheet({ id: 'details', group })} />
        </main>
      )}

      {isWriting && (
        <SheetWriter key={writing.id} start={page.current ? { ...writing, draft: page.current } : writing} onChange={keepPage} onClose={stopWriting}
          onPractise={(draft) => openScore(ownScore(writing.id, draft))} />
      )}
      {tab === 'learn' && !writing && practice.score && (
        <ScorePractice key={practice.id} practice={practice} isListening={isListening} onChange={writeSheet} onOther={isSongPractised ? practice.close : () => setSheet({ id: 'score' })} />
      )}
      {tab === 'learn' && !writing && !practice.score && (
        <PlayAlong key={saved?.song.id ?? 'live'} harmony={harmony} isListening={isListening && !saved} chart={saved?.chart ?? chordChart} player={saved?.player ?? player}
          match={saved ? null : match} lyrics={saved ? null : songId.lyrics} fileName={saved ? savedFileName(saved.song) : listener.currentFile?.name}
          isSaved={Boolean(saved)} libraryMatch={saved ? null : songId.libraryMatch} songSequence={songId.songSequence} progressionError={songId.progressionError}
          onScore={() => setSheet({ id: 'score' })} onPractise={practiseSong} />
      )}

      {tab === 'songs' && (
        <main id="view-songs" role="tabpanel" aria-labelledby="tab-songs">
          <LibraryPanel library={library} heard={heard} onOpen={learnSong} onFindName={() => setSheet({ id: 'name' })}>
            {match && <NowPlaying match={match} stripe={coverOf(ownSong)} onLearn={() => { closeSaved(); setTab('learn'); }} />}
          </LibraryPanel>
        </main>
      )}

      {isSavedShown && <SavedSongBar song={saved.song} player={saved.player} onClose={closeSaved} />}
      {!isStarting && !isSavedShown && !isWriting && (
        <Controls isReady isActive={isActive} player={player} onMute={listener.setMuted} onMicrophone={listenMic} onDevice={listenDevice} onFile={openFile} onStop={stop}>
          <DockStatus model={model} session={session} levelStore={levelStore} gainDb={display?.gainDb ?? 0}
            isBoosted={display?.isBoosted ?? false} music={display?.music} isPlaying={Boolean(player)} />
          <LoadProgress model={model} />
        </Controls>
      )}

      {sheet?.id === 'settings' && <SettingsSheet model={model} display={display} inputs={inputs} inputId={inputId} onChooseInput={chooseInput}
        isFlashOn={isFlashOn} onFlash={setFlash} labHref={LAB_HREF} onClose={closeSheet} />}
      {sheet?.id === 'colours' && <ColoursSheet musicalKey={isListening ? harmony.key : null} chord={isListening ? harmony.changes.at(-1) ?? null : null} onGame={playColours} onClose={closeSheet} />}
      {sheet?.id === 'colourGame' && <ColourGame sound={sheet.sound} onClose={closeSheet} />}
      {sheet?.id === 'heard' && <HeardSheet display={display} styleStatus={styleStatus} onClose={closeSheet} />}
      {sheet?.id === 'details' && <DetailsSheet group={sheet.group} lens={lens} stopLive={stop} changes={harmony.changes} music={isListening ? display?.music ?? null : null} instruments={display?.instruments ?? null}
        fileAnalysis={fileAnalysis} player={player} hasFile={Boolean(listener.currentFile)} onClose={closeSheet} />}
      {sheet?.id === 'phone' && <PhoneSheet onClose={closeSheet} />}
      {sheet?.id === 'score' && <ScoreSheet onOpen={openScore} onWrite={writeSheet} onRecording={openRecording} onClose={closeSheet} />}
      {sheet?.id === 'name' && <SongNameSheet songId={songId} isListening={isListening} onClose={closeSheet} />}
    </div>
  );
}

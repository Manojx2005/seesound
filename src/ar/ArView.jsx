import { useBodyMotion } from './bodyMotion.js';
import { useSoundDrive } from './useSoundDrive.js';
import { useFaces } from './useFaces.js';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useBeatFlashSetting } from '../components/Harmony.jsx';
import { usePersonMask } from './usePersonMask.js';
import { harmonyColor } from '../harmony/colors.js';
import { ColorChart } from '../learn/ColorChart.jsx';
import { ResetColours } from '../learn/ResetColours.jsx';
import { predictNext } from '../learn/predict.js';
import { usePalette } from '../hooks/usePalette.js';
import { t, useLang } from '../ui/i18n/index.js';
import { HudBottom, HudTop } from './ArHud.jsx';
import { ArSettings } from './ArSettings.jsx';
import { arStatusLine } from './arStatus.js';
import { FACING } from './camera.js';
import { ChordCards } from './ChordCards.jsx';
import { CrowdLine } from './CrowdLine.jsx';
import { DebugOverlay } from './DebugOverlay.jsx';
import { median } from '../audio/loudness.js';
import { isDebug } from './phone.js';
import { isTouchDevice } from './phoneAddress.js';
import { PhoneQr } from './PhoneQr.jsx';
import { DEMO } from './demoSong.js';
import { ClipSheet } from './recording/ClipSheet.jsx';
import { useRecorder } from './recording/useRecorder.js';
import { ChordWash, ScreenFx } from './ScreenFx.jsx';
import { DEFAULT_EFFECT, DEFAULT_RIBBON, effectiveTarget, hasStageLight, isMusicPlaying, isRibbon, isVision, readFxSettings, saveFxSetting } from './screenFx.js';
import { canShareComputerAudio } from './musicSources.js';
import { StaffStrip } from './StaffStrip.jsx';
import { StageLight } from './StageLight.jsx';
import { StartScreen } from './StartScreen.jsx';
import { createSpotTracker, SPOT_HOLD_MS, targetsInView } from './spotTargets.js';
import { useArSession } from './useArSession.js';
import { useFullscreen } from './useFullscreen.js';
import { useMusicGate } from './useMusicGate.js';
import { usePlayerDetector } from './usePlayerDetector.js';
import { Garden } from '../garden/Garden.jsx';
import { FlowerSheet } from '../garden/FlowerSheet.jsx';
import { plant } from '../garden/gardenStore.js';
import { parseSongFileName } from '../library/landmark.js';
import { useSongFlower } from './vision/useSongFlower.js';
import { VisionCanvas } from './vision/VisionCanvas.jsx';
import '../garden/garden.css';

export { ChordCards } from './ChordCards.jsx';

const LATENCY_HISTORY = 16;
const SONG_BREAK_MS = 8000; // the song is over after this long without music; a shorter pause only holds the flower still
const HINT_KEY = 'seesound.ar.tapped';

function hasTapped() {
  try { return localStorage.getItem(HINT_KEY) === 'true'; } catch { return false; }
}

/** The whole view under the controls: a press opens the flower or the door there. */
function TapLayer({ look, onSpot }) {
  const [isKnown, setKnown] = useState(hasTapped);
  const open = (event) => {
    const box = event.currentTarget.getBoundingClientRect();
    // From the keyboard there is no place: back to the first one.
    onSpot(event.detail === 0 ? null : [(event.clientX - box.left) / box.width, (event.clientY - box.top) / box.height]);
    setKnown(true);
    try { localStorage.setItem(HINT_KEY, 'true'); } catch { /* it will be shown again */ }
  };
  return (
    <>
      <button type="button" className="ar-tap" aria-label={t(`ar.tap.${look}`)} onClick={open} />
      {!isKnown && <p className="hud-pill ar-tap-hint" aria-hidden="true">{t(`ar.tap.${look}`)}</p>}
    </>
  );
}

/** The AR settings (effect, Band / Speaker, crowd line, staff), saved between visits. */
function useFxSettings() {
  const [settings, setSettings] = useState(readFxSettings);
  const update = useCallback((name, value) => {
    saveFxSetting(name, value);
    setSettings((prev) => ({ ...prev, [name]: value }));
  }, []);
  return [settings, update];
}

/** Project both detectors through the same camera crop before matching faces to people. */
function TrackedStage({ crowdLine, players, videoRef, facing, enabled, ...props }) {
  const people = useBodyMotion(videoRef, players);
  const faces = useFaces(videoRef, enabled, facing);
  const [track] = useState(createSpotTracker);
  const [targets, setTargets] = useState([]);
  const [view, setView] = useState(() => ({ width: globalThis.innerWidth || 1, height: globalThis.innerHeight || 1 }));
  useEffect(() => {
    const onResize = () => setView({ width: globalThis.innerWidth || 1, height: globalThis.innerHeight || 1 });
    globalThis.addEventListener?.('resize', onResize);
    return () => globalThis.removeEventListener?.('resize', onResize);
  }, []);
  const bodies = useMemo(() => {
    const video = videoRef.current;
    const size = video && { width: video.videoWidth, height: video.videoHeight };
    return targetsInView(people, size, view, facing === FACING.front);
  }, [people, view, facing, videoRef]);

  useEffect(() => {
    const video = videoRef.current;
    const size = video && { width: video.videoWidth, height: video.videoHeight };
    const now = performance.now();
    const visibleFaces = targetsInView(faces, size, view, facing === FACING.front);
    const audience = targetsInView(players.audience ?? [], size, view, facing === FACING.front);
    const next = track(bodies, visibleFaces, now, audience, crowdLine);
    setTargets(next);
    if (!next.some((p) => p.held)) return;
    const timeout = setTimeout(() => setTargets(next.filter((p) => !p.held)), SPOT_HOLD_MS);
    return () => clearTimeout(timeout);
  }, [bodies, faces, view, facing, videoRef, track, players.audience, crowdLine]);
  return <StageLight {...props} targets={targets} />;
}

/**
 * The camera with ribbons of sound, stage light and screen effects, as in the "Ribbons of sound" design: the chord on
 * top, the effect bar and the stop button at the bottom, everything else behind the settings.
 */
export default function ArView() {
  useLang();
  usePalette();
  const { camera, listener, wakeLock, isActive, isListening, begin, switchSource, end, resumeFromTap } = useArSession();
  const { session, harmony } = listener;
  const [isFlashOn, setFlash] = useBeatFlashSetting();
  const [isChartOpen, setChartOpen] = useState(false);
  const [isSettingsOpen, setSettingsOpen] = useState(false);
  const [isAdjustingLine, setAdjustingLine] = useState(false);
  const lastEffectRef = useRef(DEFAULT_EFFECT); // what "effects on" brings back
  const fullscreen = useFullscreen();
  const isTouch = isTouchDevice();
  const canComputer = canShareComputerAudio(globalThis.navigator, isTouch);
  const [lightMs, setLightMs] = useState(null);
  const latenciesRef = useRef([]);
  const debug = isDebug();
  const now = isListening ? harmony.changes.at(-1) ?? null : null;
  const noteColor = now ? harmonyColor(now.root, now.quality) : null; // the controls glow in the chord's colour
  const next = now ? predictNext(harmony.changes, harmony.key) : null;
  const musicalKey = isListening ? harmony.key : null;
  const melody = isListening ? listener.melody ?? null : null;
  const beat = harmony.beats.at(-1) ?? null;
  // The light and the effects only come on while music plays, and fade out after a short silence.
  const demo = session.source === 'demo';
  const isMusicOn = useMusicGate(isMusicPlaying(session.status, demo || listener.isMusic));
  const root = useRef(null);
  const [fx, setFx] = useFxSettings();
  const look = isVision(fx.effect) ? fx.effect : null; // these grow from the song alone: no people, players or stage light
  const isSongOn = useMusicGate(isMusicOn, SONG_BREAK_MS) && isActive;
  const [songTitle, setSongTitle] = useState(null); // of the file being played
  const song = useSongFlower({ harmony, melody, isOn: isSongOn, title: songTitle });
  const [spot, setSpot] = useState(null);
  const [page, setPage] = useState(null); // over everything: { flower } or 'garden'
  const drive = useSoundDrive(root, listener.level, beat, isMusicOn && isListening);
  const hasCamera = camera.status === 'on';
  // Music from this device (Spotify on the phone, a song, the computer's sound): effects over the whole view, no
  // stage light and no player detection.
  const target = effectiveTarget(fx.target, session.source);
  const showLight = hasStageLight(target) && !look;
  const isBand = target === 'band' && isRibbon(fx.effect);
  // The detector runs while the camera is on and there is a stage: it finds the band for the effects and aims the light.
  const players = usePlayerDetector(camera.videoRef, isActive && hasCamera && showLight);
  // The audience line only shows while it is being adjusted (from the settings).
  const showCrowdLine = isActive && isBand && isAdjustingLine;
  if (fx.effect !== 'off') lastEffectRef.current = fx.effect;
  const lastRibbonRef = useRef(DEFAULT_RIBBON); // what "Ribbons" brings back
  if (isRibbon(fx.effect)) lastRibbonRef.current = fx.effect;
  const isWorld = look === 'world' && hasCamera && isSongOn; // the camera waits in a small window
  const status = arStatusLine(session);
  const isLive = isListening && session.status !== 'paused';
  const fallback = isLive ? t('ar.waitingShort') : status.text;
  const openChart = () => { setSettingsOpen(false); setChartOpen(true); };
  const adjustLine = () => { setSettingsOpen(false); setAdjustingLine(true); };
  const [trackFaces, setTrackFaces] = useState(true);
  const peopleRef = usePersonMask(camera.videoRef, isActive && hasCamera && isRibbon(fx.effect), isMusicOn);

  const isMirrored = camera.facing === FACING.front;
  const recorder = useRecorder({
    readScene: () => ({ video: hasCamera ? camera.videoRef.current : null, isMirrored, root: root.current, chord: isMusicOn ? now : null, color: noteColor, isWindow: isWorld }),
    openAudio: listener.openAudio,
  });
  const isRecording = recorder.status === 'recording' || recorder.status === 'finishing';
  const { markColour } = recorder;
  useEffect(() => { if (isRecording) markColour(noteColor); }, [isRecording, noteColor, markColour]);
  const record = { ...recorder, start: () => { setSettingsOpen(false); setAdjustingLine(false); recorder.start(); } };

  const openFlower = useCallback((flower) => { setSettingsOpen(false); setPage({ flower }); }, []);
  // The song is over: its flower opens by itself, but never over a recording or something the person is doing.
  const wasSongOn = useRef(false);
  const isBusy = isRecording || recorder.status === 'done' || isSettingsOpen || isChartOpen || page !== null;
  useEffect(() => {
    if (wasSongOn.current && !isSongOn && isActive && fx.effect === 'bloom' && song.flower && !isBusy) openFlower(song.flower);
    wasSongOn.current = isSongOn;
  }, [isSongOn]); // eslint-disable-line react-hooks/exhaustive-deps -- once, when the song ends
  const stop = () => {
    end();
    if (look && song.flower) openFlower(song.flower);
  };
  const listenToSong = (start) => (file) => { setSongTitle(parseSongFileName(file.name).title || null); start('song', file); };
  const listen = (start, source) => { setSongTitle(null); start(source); };
  const keep = (name) => {
    if (!plant({ ...page.flower, name })) return false;
    setPage('garden');
    return true;
  };
  const grow = () => {
    setPage(null);
    setFx('effect', 'bloom');
    if (!isActive) listen(begin, 'microphone');
  };

  const onPulse = useCallback((beat, paintedAt) => {
    if (!Number.isFinite(beat?.flashAt)) return;
    latenciesRef.current = [...latenciesRef.current, paintedAt - beat.flashAt].slice(-LATENCY_HISTORY);
    setLightMs(median(latenciesRef.current));
  }, []);

  return (
    <div ref={root} className={`ar-root${camera.status === 'on' ? ' has-camera' : ''}${isWorld ? ' is-world' : ''}`} style={noteColor ? { '--note': noteColor } : undefined}>
      <video ref={camera.videoRef} className={`ar-video${camera.facing === FACING.front ? ' is-mirrored' : ''}`} playsInline muted autoPlay aria-hidden="true" />
      {isActive && look && (
        <div className="screen-fx" data-effect={look}>
          {!hasCamera && look !== 'world' && <ChordWash isMusicOn={isSongOn} chord={now ?? (demo ? DEMO.chords[0] : null)} musicalKey={musicalKey} melody={melody} />}
          <VisionCanvas look={look} growth={song.growth} shape={song.shape} spot={spot} isOn={isSongOn && page === null} isPlaying={isMusicOn}
            beatAt={Number.isFinite(beat?.flashAt) ? beat.flashAt : null} isFlashOn={isFlashOn} onFrame={recorder.onLight} />
        </div>
      )}
      {isActive && (look === 'bloom' || look === 'door') && <TapLayer look={look} onSpot={setSpot} />}
      {isActive && !look && (
        <ScreenFx drive={drive} videoRef={camera.videoRef} chord={now ?? (demo ? DEMO.chords[0] : null)} musicalKey={musicalKey} melody={melody} effect={fx.effect} target={target} isMusicOn={isMusicOn} beat={beat} isRippleOn={isFlashOn}
          isMirrored={isMirrored} onFrame={recorder.onLight} hasCamera={hasCamera} crowdLine={fx.crowdLine} boxes={players.boxes} peopleRef={peopleRef} />
      )}
      {isListening && showLight && (
        <div className="ar-light" data-on={isMusicOn}>
          <TrackedStage crowdLine={fx.crowdLine} key={camera.facing} players={players} videoRef={camera.videoRef} facing={camera.facing}
            enabled={trackFaces && isActive && hasCamera} chord={now} musicalKey={musicalKey} melody={melody} beat={beat} isFlashOn={isFlashOn} onPulse={debug ? onPulse : null} showLabels={fx.showScore} />
        </div>
      )}
      {isChartOpen && (
        <section className="ar-sheet" aria-label={t('chart.title')}>
          <button type="button" className="ar-pill ar-sheet-close" onClick={() => setChartOpen(false)}>{t('ar.close')}</button>
          <ColorChart musicalKey={musicalKey} current={now} />
          <ResetColours className="ar-pill" />
        </section>
      )}
      {!isActive && (
        <StartScreen errorKey={camera.errorKey} audioError={session.status === 'error' ? session.error : null} onStart={() => listen(begin, 'microphone')} onDemo={() => listen(begin, 'demo')}
          onSong={listenToSong(begin)} onComputer={canComputer ? () => listen(begin, 'computer') : null}
          onDevice={() => { setFx('target', 'device'); listen(begin, 'microphone'); }} onGarden={() => setPage('garden')}
          phone={isTouch ? null : <PhoneQr />} />
      )}
      {isActive && (
        <>
          <HudTop chord={now} isMusicOn={isMusicOn} fallback={fallback} isSettingsOpen={isSettingsOpen}
            onSettings={() => setSettingsOpen((open) => !open)} fullscreen={fullscreen} recordedSeconds={isRecording ? recorder.seconds : null} />
          {camera.errorKey && <p className="ar-error ar-toast" role="alert">{t(camera.errorKey)}</p>}
          {!camera.errorKey && session.status === 'error' && <p className="ar-error ar-toast" role="alert">{session.error}</p>}
          {recorder.status === 'error' && <p className="ar-error ar-toast" role="alert">{t('ar.rec.failed')}</p>}
          {fx.showScore && (
            <>
              <ChordCards now={now} next={next} musicalKey={musicalKey} />
              <StaffStrip now={now} next={next} label={t('ar.staff')} />
            </>
          )}
          {showCrowdLine && (
            <>
              <CrowdLine value={fx.crowdLine} onChange={(value) => setFx('crowdLine', value)} />
              <button type="button" className="hud-pill hud-line-done" onClick={() => setAdjustingLine(false)}>{t('ar.fx.lineDone')}</button>
            </>
          )}
          {debug && <DebugOverlay getStats={listener.getStats} harmony={harmony} lightMs={lightMs} wakeLock={wakeLock} melody={melody} players={players} />}
          <HudBottom effect={fx.effect} ribbon={lastRibbonRef.current} onEffect={(value) => setFx('effect', value)} onStop={stop} recorder={record}
            hasFlower={Boolean(song.flower)} onFlower={() => openFlower(song.flower)}
            isResumeBlocked={Boolean(session.blocked)} onResume={resumeFromTap} />
          {recorder.clip && <ClipSheet clip={recorder.clip} onClose={recorder.close} />}
          {isSettingsOpen && (
            <ArSettings trackFaces={trackFaces} onFaces={setTrackFaces} target={fx.target} isEffectOn={fx.effect !== 'off'} isFlashOn={isFlashOn} showScore={fx.showScore}
              wakeLockError={wakeLock.error} isFlipDisabled={camera.status === 'starting'} canFullscreen={fullscreen.isSupported}
              source={session.source} canComputer={canComputer} onMicrophone={() => listen(switchSource, 'microphone')}
              onSong={listenToSong(switchSource)} onComputer={() => listen(switchSource, 'computer')}
              ribbon={isRibbon(fx.effect) ? fx.effect : null} onRibbon={(value) => setFx('effect', value)} onGarden={() => { setSettingsOpen(false); setPage('garden'); }}
              onTarget={(value) => setFx('target', value)} onEffectOn={(on) => setFx('effect', on ? lastEffectRef.current : 'off')}
              onFlash={setFlash} onScore={(on) => setFx('showScore', on)} onAdjustLine={adjustLine} onFlip={camera.flip}
              onChart={openChart} onClose={() => setSettingsOpen(false)} />
          )}
        </>
      )}
      {page === 'garden' && <Garden onGrow={grow} onClose={() => setPage(null)} />}
      {page?.flower && <FlowerSheet key={page.flower.id} flower={page.flower} onKeep={keep} onClose={() => setPage(null)} />}
    </div>
  );
}

import { useCallback, useEffect, useRef, useState } from 'react';
import { useBeatFlashSetting } from '../components/Harmony.jsx';
import { ColorChart } from '../learn/ColorChart.jsx';
import { predictNext } from '../learn/predict.js';
import { t, useLang } from '../ui/i18n/index.js';
import { HudBottom, HudTop } from './ArHud.jsx';
import { ArSettings } from './ArSettings.jsx';
import { arStatusLine } from './arStatus.js';
import { FACING } from './camera.js';
import { ChordCards } from './ChordCards.jsx';
import { CrowdLine } from './CrowdLine.jsx';
import { DebugOverlay } from './DebugOverlay.jsx';
import { median } from './harmonyRun.js';
import { isDebug } from './phone.js';
import { isTouchDevice } from './phoneAddress.js';
import { PhoneQr } from './PhoneQr.jsx';
import { ScreenFx } from './ScreenFx.jsx';
import { DEFAULT_EFFECT, effectiveTarget, hasStageLight, isMusicPlaying, readFxSettings, saveFxSetting } from './screenFx.js';
import { canShareComputerAudio } from './musicSources.js';
import { StaffStrip } from './StaffStrip.jsx';
import { StageLight } from './StageLight.jsx';
import { StartScreen } from './StartScreen.jsx';
import { targetsInView } from './spotTargets.js';
import { useArSession } from './useArSession.js';
import { useFullscreen } from './useFullscreen.js';
import { useMusicGate } from './useMusicGate.js';
import { usePlayerDetector } from './usePlayerDetector.js';

export { ChordCards } from './ChordCards.jsx';

const LATENCY_HISTORY = 16;

/** The AR settings (effect, Band / Speaker, crowd line, staff), saved between visits. */
function useFxSettings() {
  const [settings, setSettings] = useState(readFxSettings);
  const update = useCallback((name, value) => {
    saveFxSetting(name, value);
    setSettings((prev) => ({ ...prev, [name]: value }));
  }, []);
  return [settings, update];
}

/**
 * What the stage light aims at, in view %: null while the detector isn't running (fixed beams), else the players and
 * loudspeakers it found (possibly none). Recomputed with each detection and when the screen turns.
 */
function useSpotTargets(players, videoRef, isMirrored) {
  const [view, setView] = useState(() => ({ width: globalThis.innerWidth || 1, height: globalThis.innerHeight || 1 }));
  useEffect(() => {
    const onResize = () => setView({ width: globalThis.innerWidth || 1, height: globalThis.innerHeight || 1 });
    globalThis.addEventListener?.('resize', onResize);
    return () => globalThis.removeEventListener?.('resize', onResize);
  }, []);
  if (players.status !== 'ready') return null;
  const video = videoRef.current;
  const size = video ? { width: video.videoWidth, height: video.videoHeight } : null;
  return targetsInView(players.targets, size, view, isMirrored);
}

/**
 * The camera with coloured stage light and screen effects, as in the "Effects on the screen" design: a status pill and
 * the effect's name on top, the effect bar and the stop button at the bottom, everything else behind the settings.
 */
export default function ArView() {
  useLang();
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
  const next = now ? predictNext(harmony.changes, harmony.key) : null;
  const musicalKey = isListening ? harmony.key : null;
  const melody = isListening ? listener.melody ?? null : null;
  const beat = harmony.beats.at(-1) ?? null;
  // The light and the effects only come on while music plays, and fade out after a short silence.
  const isMusicOn = useMusicGate(isMusicPlaying(session.status, listener.isMusic));
  const [fx, setFx] = useFxSettings();
  const hasCamera = camera.status === 'on';
  // Music from this device (Spotify on the phone, a song, the computer's sound): effects over the whole view, no
  // stage light and no player detection.
  const target = effectiveTarget(fx.target, session.source);
  const showLight = hasStageLight(target);
  const isBand = target === 'band' && fx.effect !== 'off';
  // The detector runs while the camera is on and there is a stage: it finds the band for the effects and aims the light.
  const players = usePlayerDetector(camera.videoRef, isActive && hasCamera && showLight);
  // The audience line only shows while it is being adjusted (from the settings).
  const showCrowdLine = isActive && isBand && isAdjustingLine;
  if (fx.effect !== 'off') lastEffectRef.current = fx.effect;
  const status = arStatusLine(session);
  const isLive = isListening && session.status !== 'paused';
  const fallback = isLive ? t('ar.waitingShort') : status.text;
  const openChart = () => { setSettingsOpen(false); setChartOpen(true); };
  const adjustLine = () => { setSettingsOpen(false); setAdjustingLine(true); };
  const spotTargets = useSpotTargets(players, camera.videoRef, camera.facing === FACING.front);

  const onPulse = useCallback((beat, paintedAt) => {
    if (!Number.isFinite(beat?.flashAt)) return;
    latenciesRef.current = [...latenciesRef.current, paintedAt - beat.flashAt].slice(-LATENCY_HISTORY);
    setLightMs(median(latenciesRef.current));
  }, []);

  return (
    <div className={`ar-root${camera.status === 'on' ? ' has-camera' : ''}`}>
      <video ref={camera.videoRef} className={`ar-video${camera.facing === FACING.front ? ' is-mirrored' : ''}`} playsInline muted autoPlay aria-hidden="true" />
      {isActive && (
        <ScreenFx videoRef={camera.videoRef} effect={fx.effect} target={target} isMusicOn={isMusicOn} beat={beat}
          isMirrored={camera.facing === FACING.front} hasCamera={hasCamera} crowdLine={fx.crowdLine} boxes={players.boxes} />
      )}
      {isListening && showLight && (
        <div className="ar-light" data-on={isMusicOn}>
          <StageLight chord={now} musicalKey={musicalKey} melody={melody} beat={beat} isFlashOn={isFlashOn} onPulse={debug ? onPulse : null} targets={spotTargets} showLabels={fx.showScore} />
        </div>
      )}
      {isChartOpen && (
        <section className="ar-sheet" aria-label={t('chart.title')}>
          <button type="button" className="ar-pill ar-sheet-close" onClick={() => setChartOpen(false)}>{t('ar.close')}</button>
          <ColorChart musicalKey={musicalKey} current={now} />
        </section>
      )}
      {!isActive && (
        <StartScreen errorKey={camera.errorKey} audioError={session.status === 'error' ? session.error : null} onStart={() => begin('microphone')} onDemo={() => begin('demo')}
          onSong={(file) => begin('song', file)} onComputer={canComputer ? () => begin('computer') : null}
          onDevice={() => { setFx('target', 'device'); begin('microphone'); }}
          phone={isTouch ? null : <PhoneQr />} />
      )}
      {isActive && (
        <>
          <HudTop chord={now} isMusicOn={isMusicOn} fallback={fallback} effect={fx.effect} isSettingsOpen={isSettingsOpen}
            onSettings={() => setSettingsOpen((open) => !open)} fullscreen={fullscreen} />
          {camera.errorKey && <p className="ar-error ar-toast" role="alert">{t(camera.errorKey)}</p>}
          {!camera.errorKey && session.status === 'error' && <p className="ar-error ar-toast" role="alert">{session.error}</p>}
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
          <HudBottom effect={fx.effect} onEffect={(value) => setFx('effect', value)} onStop={end}
            isResumeBlocked={Boolean(session.blocked)} onResume={resumeFromTap} />
          {isSettingsOpen && (
            <ArSettings target={fx.target} isEffectOn={fx.effect !== 'off'} isFlashOn={isFlashOn} showScore={fx.showScore}
              wakeLockError={wakeLock.error} isFlipDisabled={camera.status === 'starting'} canFullscreen={fullscreen.isSupported}
              source={session.source} canComputer={canComputer} onMicrophone={() => switchSource('microphone')}
              onSong={(file) => switchSource('song', file)} onComputer={() => switchSource('computer')}
              onTarget={(value) => setFx('target', value)} onEffectOn={(on) => setFx('effect', on ? lastEffectRef.current : 'off')}
              onFlash={setFlash} onScore={(on) => setFx('showScore', on)} onAdjustLine={adjustLine} onFlip={camera.flip}
              onChart={openChart} onClose={() => setSettingsOpen(false)} />
          )}
        </>
      )}
    </div>
  );
}

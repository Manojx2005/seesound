import { useCallback, useRef, useState } from 'react';
import { useBeatFlashSetting } from '../components/Harmony.jsx';
import { LangSwitch } from '../components/nav/AppHeader.jsx';
import { ColorChart } from '../learn/ColorChart.jsx';
import { predictNext } from '../learn/predict.js';
import { t, useLang } from '../ui/i18n/index.js';
import { keyLabel } from '../ui/i18n/terms.js';
import { ArControls } from './ArControls.jsx';
import { arStatusLine } from './arStatus.js';
import { FACING } from './camera.js';
import { ChordCards } from './ChordCards.jsx';
import { DebugOverlay } from './DebugOverlay.jsx';
import { median } from './harmonyRun.js';
import { isDebug, isMelodyOff } from './phone.js';
import { StaffStrip } from './StaffStrip.jsx';
import { StageLight } from './StageLight.jsx';
import { StartScreen } from './StartScreen.jsx';
import { useArSession } from './useArSession.js';

export { ChordCards } from './ChordCards.jsx';

const LATENCY_HISTORY = 16;

function ArHeader({ status, musicalKey, isChartOpen, onToggleChart }) {
  return (
    <header className="ar-top">
      <a className="ar-brand" href={import.meta.env.BASE_URL}>SeeSound</a>
      <p className="ar-status" data-tone={status.tone} role="status">{musicalKey ? `${status.text} · ${keyLabel(musicalKey.label)}` : status.text}</p>
      <div className="ar-top-tools">
        <button type="button" className="ar-pill" aria-expanded={isChartOpen} onClick={onToggleChart}>{t('ar.colorChart')}</button>
        <LangSwitch />
      </div>
    </header>
  );
}

/**
 * The camera with coloured stage light on top: each note of the chord is a beam in its colour, fog catches
 * the light, the floor pulses on the beat, and a staff shows the chord now and the likely next one.
 */
export default function ArView() {
  useLang();
  const { camera, listener, wakeLock, isActive, isListening, begin, end, resumeFromTap } = useArSession();
  const { session, harmony } = listener;
  const [isFlashOn, setFlash] = useBeatFlashSetting();
  const [isChartOpen, setChartOpen] = useState(false);
  const [lightMs, setLightMs] = useState(null);
  const latenciesRef = useRef([]);
  const debug = isDebug();
  const isMelodyOn = !isMelodyOff();
  const now = isListening ? harmony.changes.at(-1) ?? null : null;
  const next = now ? predictNext(harmony.changes, harmony.key) : null;
  const musicalKey = isListening ? harmony.key : null;
  const melody = isListening ? listener.melody ?? null : null;

  const onPulse = useCallback((beat, paintedAt) => {
    if (!Number.isFinite(beat?.flashAt)) return;
    latenciesRef.current = [...latenciesRef.current, paintedAt - beat.flashAt].slice(-LATENCY_HISTORY);
    setLightMs(median(latenciesRef.current));
  }, []);

  return (
    <div className={`ar-root${camera.status === 'on' ? ' has-camera' : ''}`}>
      <video ref={camera.videoRef} className={`ar-video${camera.facing === FACING.front ? ' is-mirrored' : ''}`} playsInline muted autoPlay aria-hidden="true" />
      {isListening && <StageLight chord={now} musicalKey={musicalKey} melody={melody} beat={harmony.beats.at(-1) ?? null} isFlashOn={isFlashOn} onPulse={debug ? onPulse : null} />}
      <ArHeader status={arStatusLine(session)} musicalKey={musicalKey} isChartOpen={isChartOpen} onToggleChart={() => setChartOpen((open) => !open)} />
      {isChartOpen && (
        <section className="ar-sheet" aria-label={t('chart.title')}>
          <button type="button" className="ar-pill ar-sheet-close" onClick={() => setChartOpen(false)}>{t('ar.close')}</button>
          <ColorChart musicalKey={musicalKey} current={now} />
        </section>
      )}
      {!isActive && (
        <StartScreen errorKey={camera.errorKey} audioError={session.status === 'error' ? session.error : null} onStart={() => begin('microphone')} onDemo={() => begin('demo')} />
      )}
      {isActive && (
        <>
          {camera.errorKey && <p className="ar-error ar-toast" role="alert">{t(camera.errorKey)}</p>}
          <ChordCards now={now} next={next} musicalKey={musicalKey} />
          <StaffStrip now={now} next={next} label={t('ar.staff')} />
          {debug && <DebugOverlay getStats={listener.getStats} harmony={harmony} lightMs={lightMs} wakeLock={wakeLock} melody={melody} />}
          <ArControls isFlipDisabled={camera.status === 'starting'} isFlashOn={isFlashOn} isMelodyOn={isMelodyOn} isResumeBlocked={Boolean(session.blocked)} wakeLockError={wakeLock.error} onFlip={camera.flip} onFlashChange={setFlash} onResume={resumeFromTap} onStop={end} />
        </>
      )}
    </div>
  );
}

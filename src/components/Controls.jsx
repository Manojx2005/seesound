import { useSyncExternalStore } from 'react';
import { levelReadout, statusLine } from '../ui/copy.js';
import { Icon } from '../ui/icons.jsx';
import { t, useLang } from '../ui/i18n/index.js';
import { AudioPlayer } from './AudioPlayer.jsx';

const CLEAR_MUSIC = 0.5; // the "is it music?" score from which the dock says it hears music

export function MicPicker({ inputs, inputId, onChooseInput }) {
  return (
    <label className="mic-select">
      <span>{t('controls.micLabel')}</span>
      <select className="select" value={inputId ?? ''} onChange={(event) => onChooseInput(event.target.value)}>
        <option value="">{t('controls.micDefault')}</option>
        {inputs.map((input) => <option key={input.id} value={input.id}>{input.label}</option>)}
      </select>
    </label>
  );
}

/** Start or stop listening. isHero: the large one on the start screen, with its word under it. */
export function ListenButton({ isReady, isActive, onMicrophone, onStop, isHero = false }) {
  const label = isActive ? t('controls.stop') : t('controls.mic');
  return (
    <button className={isHero ? 'listen-hero' : 'listen-button'} type="button" disabled={!isReady && !isActive}
      aria-label={isHero ? undefined : label} onClick={isActive ? onStop : onMicrophone}>
      <span className="listen-disc"><Icon name={isActive ? 'stop' : 'mic'} size={isHero ? 46 : 21} /></span>{isHero && label}
    </button>
  );
}

/** A file input dressed as whatever its children are. */
export function FilePicker({ className, isReady = true, isMultiple = false, onFiles, children, ...rest }) {
  const handleChange = (event) => {
    const files = [...event.target.files];
    event.target.value = ''; // let the same file be picked again
    if (files.length) onFiles(files);
  };
  return (
    <label className={`file ${className}`} aria-disabled={!isReady}>
      {children}
      <input type="file" accept="audio/*" multiple={isMultiple} disabled={!isReady} onChange={handleChange} {...rest} />
    </label>
  );
}

/** What the dock says: trouble first, then a quiet input, then whether music is heard. */
function dockText({ model, session, hint, music }) {
  const status = statusLine(model, session);
  if (status.tone !== 'live' || model.status === 'loading') return status;
  if (hint) return { text: hint, tone: 'live' };
  return session.status === 'listening' && music >= CLEAR_MUSIC ? { text: t('status.hearing'), tone: 'live' } : status;
}

/**
 * The status and the input level. Only this renders as the level moves. isPlaying: a file's player fills the dock, so
 * only trouble is written, above it.
 */
export function DockStatus({ model, session, levelStore, gainDb = 0, isBoosted = false, music, isPlaying = false }) {
  const level = useSyncExternalStore(levelStore.subscribe, levelStore.get);
  const input = levelReadout(level, gainDb, isBoosted);
  const status = dockText({ model, session, hint: input.hint, music });
  if (isPlaying) {
    return <p className={status.tone === 'error' ? 'status dock-notice' : 'sr-only'} data-tone={status.tone} role="status">{status.text}</p>;
  }
  return (
    <div className="dock-status">
      <p className="status" data-tone={status.tone} role="status" title={status.text}>{status.text}</p>
      <div className="level" role="meter" aria-label={t('meter.input')} aria-valuemin={0} aria-valuemax={100}
        aria-valuenow={Math.round(input.fraction * 100)} aria-valuetext={input.text}>
        <span style={{ transform: `scaleX(${input.fraction})` }} />
      </div>
    </div>
  );
}

export function LoadProgress({ model }) {
  if (model.status !== 'loading') return null;
  const progress = model.total > 0 ? Math.min(1, model.loaded / model.total) : 0;
  return <div className="progress" aria-hidden="true"><div className="progress-fill" style={{ transform: `scaleX(${progress})` }} /></div>;
}

/** The floating dock, in the same place on every page: listen or stop, the player or the input level (children), this device's music while nothing is heard, open a file. */
export function Controls({ isReady, isActive, player, onMute = null, onMicrophone, onDevice, onFile, onStop, children }) {
  useLang();
  return (
    <section className="dock" aria-label={t('source.label')}>
      <ListenButton isReady={isReady} isActive={isActive} onMicrophone={onMicrophone} onStop={onStop} />
      {player && <AudioPlayer key={player.src} element={player} onMute={onMute} />}
      {children}
      {!isActive && !player && (
        <button type="button" className="icon-button" disabled={!isReady} aria-label={t('controls.device')} title={t('controls.device')} onClick={onDevice}>
          <Icon name="device" />
        </button>
      )}
      <FilePicker className="icon-button" isReady={isReady} aria-label={t('controls.file')} title={t('controls.file')} onFiles={([file]) => onFile(file)}>
        <Icon name="file" />
      </FilePicker>
    </section>
  );
}

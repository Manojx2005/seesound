import { useEffect, useRef } from 'react';
import { t, useLang } from '../ui/i18n/index.js';

/** Mounts the engine's <audio> element (it is created outside React because Web Audio wires it up). */
function Player({ element }) {
  const slot = useRef(null);
  useEffect(() => {
    if (!element) return undefined;
    const container = slot.current;
    container.append(element);
    return () => element.remove();
  }, [element]);
  return <div ref={slot} className="player-slot" />;
}

function MicPicker({ inputs, inputId, onChooseInput }) {
  return (
    <label className="mic-select">
      <span>{t('controls.micLabel')}</span>
      <select value={inputId ?? ''} onChange={(event) => onChooseInput(event.target.value)}>
        <option value="">{t('controls.micDefault')}</option>
        {inputs.map((input) => <option key={input.id} value={input.id}>{input.label}</option>)}
      </select>
    </label>
  );
}

export function Controls({ isReady, isActive, player, inputs = [], inputId = null, onChooseInput = () => {}, onMicrophone, onFile, onStop }) {
  useLang();
  const handleFile = (event) => {
    const [file] = event.target.files;
    event.target.value = ''; // let the same file be picked again
    if (file) onFile(file);
  };

  return (
    <>
      <div className="controls">
        <button className="btn primary" type="button" disabled={!isReady} onClick={onMicrophone}>
          {t('controls.mic')}
        </button>
        <label className="btn file" aria-disabled={!isReady}>
          {t('controls.file')}
          <input type="file" accept="audio/*" disabled={!isReady} onChange={handleFile} />
        </label>
        {isActive && <button className="btn ghost" type="button" onClick={onStop}>{t('controls.stop')}</button>}
      </div>
      {inputs.length > 0 && <MicPicker inputs={inputs} inputId={inputId} onChooseInput={onChooseInput} />}
      <Player element={player} />
    </>
  );
}

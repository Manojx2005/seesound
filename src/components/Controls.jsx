import { useEffect, useRef } from 'react';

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

export function Controls({ isReady, isActive, player, onMicrophone, onFile, onStop }) {
  const handleFile = (event) => {
    const [file] = event.target.files;
    event.target.value = ''; // let the same file be picked again
    if (file) onFile(file);
  };

  return (
    <>
      <div className="controls">
        <button className="btn primary" type="button" disabled={!isReady} onClick={onMicrophone}>
          Listen with microphone
        </button>
        <label className="btn file" aria-disabled={!isReady}>
          Analyse an audio file
          <input type="file" accept="audio/*" disabled={!isReady} onChange={handleFile} />
        </label>
        {isActive && <button className="btn ghost" type="button" onClick={onStop}>Stop</button>}
      </div>
      <Player element={player} />
    </>
  );
}

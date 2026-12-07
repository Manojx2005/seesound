import { useCallback, useEffect, useState } from 'react';
import { listAudioInputs } from '../audio/audioEngine.js';

const INPUT_KEY = 'seesound.inputId';
const readSavedInput = () => { try { return localStorage.getItem(INPUT_KEY); } catch { return null; } };
const saveInput = (id) => { try { if (id) localStorage.setItem(INPUT_KEY, id); else localStorage.removeItem(INPUT_KEY); } catch { /* storage may be blocked */ } };

/** The list of microphones and the remembered choice (null = system default). */
export function useAudioInputs() {
  const [inputs, setInputs] = useState([]); // [{ id, label }]
  const [inputId, setInputIdState] = useState(readSavedInput);

  const refreshInputs = useCallback(async () => {
    try { setInputs(await listAudioInputs()); } catch { setInputs([]); }
  }, []);

  const setInputId = useCallback((id) => {
    const next = id || null;
    saveInput(next);
    setInputIdState(next);
  }, []);

  // Keep the list current when devices are plugged in or out.
  useEffect(() => {
    refreshInputs();
    const devices = navigator.mediaDevices;
    devices?.addEventListener?.('devicechange', refreshInputs);
    return () => devices?.removeEventListener?.('devicechange', refreshInputs);
  }, [refreshInputs]);

  return { inputs, inputId, setInputId, refreshInputs };
}

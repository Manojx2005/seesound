import { useState } from 'react';
import { Icon } from '../ui/icons.jsx';
import { t } from '../ui/i18n/index.js';

// One minute of chord progressions in C major, G major and A minor, synthesised by data/chord_testset/make_clips.py
// (our own Karplus–Strong guitar and electric piano), so it is free to bundle and show anywhere.
export const DEMO_URL = `${import.meta.env.BASE_URL}demo/demo-song.mp3`;
export const DEMO_NAME = 'SeeSound demo.mp3';

/** Fetch the bundled demo song as a File, the same kind "Analyse an audio file" gives. */
export async function loadDemoFile(fetchFn = fetch) {
  const response = await fetchFn(DEMO_URL);
  if (!response.ok) throw new Error(`demo song: HTTP ${response.status}`);
  const blob = await response.blob();
  return new File([blob], DEMO_NAME, { type: blob.type || 'audio/mpeg' });
}

const LABELS = Object.freeze({ idle: 'demo.play', loading: 'demo.loading', error: 'demo.error' });

/** "Try a demo song": music in one click, with no microphone permission and no file of your own. */
export function DemoSongButton({ onFile, isReady }) {
  const [state, setState] = useState('idle'); // 'idle' | 'loading' | 'error'
  const start = async () => {
    setState('loading');
    try {
      onFile(await loadDemoFile());
      setState('idle');
    } catch {
      setState('error');
    }
  };
  return (
    <button type="button" className="text-button" disabled={!isReady || state === 'loading'} onClick={start}>
      <Icon name="songs" /><span role={state === 'error' ? 'alert' : undefined}>{t(LABELS[state])}</span>
    </button>
  );
}

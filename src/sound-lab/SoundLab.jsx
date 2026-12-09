import { useCallback, useEffect, useState } from 'react';
import { Controls } from '../components/Controls.jsx';
import { SoundInspector } from '../components/inspector/SoundInspector.jsx';
import { downloadReview } from '../components/inspector/download.js';
import { useGenreListener } from '../hooks/useGenreListener.js';
import { useSoundLens } from '../hooks/useSoundLens.js';
import { FrameRecorder } from './FrameRecorder.jsx';
import { ReviewArchive } from './ReviewArchive.jsx';
import { addReviews } from './reports.js';

const ACTIVE = new Set(['starting', 'listening', 'silent']);

export default function SoundLab() {
  const lens = useSoundLens();
  const listener = useGenreListener(lens.onChunk);
  const { session, player } = listener;
  const [reviews, setReviews] = useState([]);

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

  const importReviews = useCallback((list) => setReviews((previous) => addReviews(previous, list)), []);
  const exportReview = useCallback((review) => {
    downloadReview(review);
    importReviews([review]);
  }, [importReviews]);

  return <>
    <header className="top">
      <a className="brand lab-back" href={import.meta.env.BASE_URL}>SeeSound</a>
    </header>
    <main className="lab-layout">
      <h1>Sound review lab</h1>
      <div className="lab-tools">
        <section className="panel lab-card" aria-labelledby="lab-input-heading">
          <h2 id="lab-input-heading">Audio source</h2>
          <Controls isReady isActive={ACTIVE.has(session.status)} player={player} inputs={listener.inputs}
            inputId={listener.inputId} onChooseInput={listener.chooseInput}
            onMicrophone={() => { lens.stopReference(); listener.startMicrophone(); }}
            onFile={(file) => { lens.stopReference(); listener.startFile(file); }} onStop={listener.stop} />
          {session.error && <p role="alert">{session.error}</p>}
          {session.source && ACTIVE.has(session.status) && <p className="lab-inline-status">
            {session.source === 'microphone' ? 'Listening to microphone' : 'Analysing local file'}
          </p>}
        </section>
        <FrameRecorder store={lens.store} />
        <ReviewArchive reviews={reviews} onImport={importReviews} />
      </div>
      <SoundInspector inline lens={lens} stopLive={listener.stop} saveReview={exportReview} />
    </main>
  </>;
}

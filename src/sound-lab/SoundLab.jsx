import { useCallback, useEffect, useState } from 'react';
import { Controls } from '../components/Controls.jsx';
import { SoundInspector } from '../components/inspector/SoundInspector.jsx';
import { downloadReview } from '../components/inspector/download.js';
import { useGenreListener } from '../hooks/useGenreListener.js';
import { useSoundLens } from '../hooks/useSoundLens.js';
import { FrameRecorder } from './FrameRecorder.jsx';
import { ReviewArchive } from './ReviewArchive.jsx';
import { addReviews } from './reports.js';
import { LangSwitch } from '../components/nav/AppHeader.jsx';
import { t, useLang } from '../ui/i18n/index.js';

const ACTIVE = new Set(['starting', 'listening', 'silent']);

export default function SoundLab() {
  useLang();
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

  useEffect(() => { document.title = t('lab.pageTitle'); });

  return <>
    <header className="top">
      <div className="brand-block">
        <a className="brand lab-back" href={import.meta.env.BASE_URL} aria-label={t('lab.back')}>SeeSound</a>
      </div>
      <div className="top-tools"><LangSwitch /></div>
    </header>
    <main className="lab-layout">
      <h1>{t('lab.title')}</h1>
      <section className="panel lab-card lab-guide" aria-labelledby="lab-guide-heading">
        <h2 id="lab-guide-heading">{t('lab.guideTitle')}</h2>
        <ol>{['lab.step1', 'lab.step2', 'lab.step3', 'lab.step4', 'lab.step5'].map((key) => <li key={key}>{t(key)}</li>)}</ol>
      </section>
      <div className="lab-tools">
        <section className="panel lab-card" aria-labelledby="lab-input-heading">
          <h2 id="lab-input-heading">{t('source.label')}</h2>
          <Controls isReady isActive={ACTIVE.has(session.status)} player={player} inputs={listener.inputs}
            inputId={listener.inputId} onChooseInput={listener.chooseInput}
            onMicrophone={() => { lens.stopReference(); listener.startMicrophone(); }}
            onFile={(file) => { lens.stopReference(); listener.startFile(file); }} onStop={listener.stop} />
          {session.error && <p role="alert">{session.error}</p>}
          {session.source && ACTIVE.has(session.status) && <p className="lab-inline-status">
            {session.source === 'microphone' ? t('lab.mic') : t('lab.file')}
          </p>}
        </section>
        <FrameRecorder store={lens.store} />
        <ReviewArchive reviews={reviews} onImport={importReviews} />
      </div>
      <SoundInspector inline lens={lens} stopLive={listener.stop} saveReview={exportReview} />
    </main>
  </>;
}

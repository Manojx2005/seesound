import { useCallback, useEffect, useState } from 'react';
import { Controls, DockStatus, ListenButton } from '../components/Controls.jsx';
import { SoundInspector } from '../components/inspector/SoundInspector.jsx';
import { downloadReview } from '../components/inspector/download.js';
import { useGenreListener } from '../hooks/useGenreListener.js';
import { useSoundLens } from '../hooks/useSoundLens.js';
import { FrameRecorder } from './FrameRecorder.jsx';
import { ReviewArchive } from './ReviewArchive.jsx';
import { addReviews } from './reports.js';
import { AppHeader, SectionLinks } from '../components/nav/AppHeader.jsx';
import { PageRibbons } from '../visual/PageRibbons.jsx';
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

  const isReady = listener.model.status !== 'error';
  const isActive = ACTIVE.has(session.status);
  const listenMic = () => { lens.stopReference(); listener.startMicrophone(); };

  return <div className="app">
    <PageRibbons harmony={listener.harmony} levelStore={listener.levelStore} isListening={isActive && session.status !== 'starting'} view="lab" />
    <AppHeader brandHref={import.meta.env.BASE_URL} arHref={import.meta.env.BASE_URL + 'ar.html'}>
      <SectionLinks baseHref={import.meta.env.BASE_URL} />
    </AppHeader>
    <main>
      <section className="lab-hero">
        <h1>{t('lab.title')}</h1>
        <p>{t('lab.lede')}</p>
      </section>
      <Controls isReady={isReady} isActive={isActive} player={player} onMute={listener.setMuted} inputs={listener.inputs}
        inputId={listener.inputId} onChooseInput={listener.chooseInput} onMicrophone={listenMic}
        onFile={(file) => { lens.stopReference(); listener.startFile(file); }} onStop={listener.stop}>
        <DockStatus model={listener.model} session={session} levelStore={listener.levelStore} gainDb={listener.display?.gainDb ?? 0}
          isBoosted={listener.display?.isBoosted ?? false} music={listener.display?.music} />
      </Controls>
      <div className="page-section">
        <SoundInspector inline lens={lens} stopLive={listener.stop} saveReview={exportReview} />
      </div>
      <div className="page-section lab-tools">
        <section className="lab-card" aria-labelledby="lab-guide-heading">
          <h2 id="lab-guide-heading">{t('lab.guideTitle')}</h2>
          <ol>{['lab.step1', 'lab.step2', 'lab.step3', 'lab.step4', 'lab.step5'].map((key) => <li key={key}>{t(key)}</li>)}</ol>
        </section>
        <FrameRecorder store={lens.store} />
        <ReviewArchive reviews={reviews} onImport={importReviews} />
      </div>
    </main>
    <ListenButton isRound isReady={isReady} isActive={isActive} onMicrophone={listenMic} onStop={listener.stop} />
  </div>;
}

import { Aura } from './components/Aura.jsx';
import { Controls } from './components/Controls.jsx';
import { JapanCard } from './components/JapanCard.jsx';
import { GenreList, Meters } from './components/Scores.jsx';
import { Stage } from './components/Stage.jsx';
import { useGenreListener } from './hooks/useGenreListener.js';

export default function App() {
  const {
    model, styleStatus, session, analysis, level, player, inputs, inputId, chooseInput, startMicrophone, startFile, stop,
  } = useGenreListener();
  const summary = analysis?.summary ?? null;
  const isActive = ['starting', 'listening', 'silent'].includes(session.status);

  return (
    <>
      <Aura families={summary?.families} />

      <header className="top">
        <div className="brand">SeeSound</div>
        <div className="phase">Prototype 0 · genre listening</div>
      </header>

      <main className="layout">
        <Stage model={model} session={session} summary={summary} japan={analysis?.japan} />

        <aside className="panel" aria-label="Controls and scores">
          <Controls
            isReady={model.status !== 'error'}
            isActive={isActive}
            player={player}
            inputs={inputs}
            inputId={inputId}
            onChooseInput={chooseInput}
            onMicrophone={startMicrophone}
            onFile={startFile}
            onStop={stop}
          />
          <Meters level={level} gainDb={analysis?.gainDb ?? 0} music={summary?.music} />
          <GenreList genres={summary?.genres} />
          <JapanCard japan={analysis?.japan ?? null} status={styleStatus} />
          <p className="foot">
            Model: AST trained on AudioSet{model.runtime ? ` on ${model.runtime}` : ''}
            {analysis ? ` · last analysis took ${Math.round(analysis.ms)} ms` : ''}
            {' · runs in your browser; audio never leaves your device.'}
          </p>
        </aside>
      </main>
    </>
  );
}

import { Aura } from './components/Aura.jsx';
import { Controls } from './components/Controls.jsx';
import { GenreList, Meters } from './components/Scores.jsx';
import { Stage } from './components/Stage.jsx';
import { useGenreListener } from './hooks/useGenreListener.js';

export default function App() {
  const { model, session, analysis, level, player, startMicrophone, startFile, stop } = useGenreListener();
  const summary = analysis?.summary ?? null;
  const isActive = ['starting', 'listening', 'silent'].includes(session.status);

  return (
    <>
      <Aura families={summary?.families} />

      <header className="top">
        <div className="brand">Chromesthesia Lens</div>
        <div className="phase">Prototype 0 · genre listening</div>
      </header>

      <main className="layout">
        <Stage model={model} session={session} summary={summary} />

        <aside className="panel" aria-label="Controls and scores">
          <Controls
            isReady={model.status === 'ready'}
            isActive={isActive}
            player={player}
            onMicrophone={startMicrophone}
            onFile={startFile}
            onStop={stop}
          />
          <Meters level={level} music={summary?.music} />
          <GenreList genres={summary?.genres} />
          <p className="foot">
            Model: AST trained on AudioSet
            {analysis ? ` · last analysis took ${Math.round(analysis.ms)} ms` : ''}
            {' · runs in your browser; audio never leaves your device.'}
          </p>
        </aside>
      </main>
    </>
  );
}

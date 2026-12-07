import { Aura } from './components/Aura.jsx';
import { Controls } from './components/Controls.jsx';
import { JapanCard } from './components/JapanCard.jsx';
import { DeepNote, GenreList, Meters } from './components/Scores.jsx';
import { Stage } from './components/Stage.jsx';
import { useGenreListener } from './hooks/useGenreListener.js';

function footText(model, display) {
  const parts = [`Quick genres: AST (AudioSet)${model.runtime ? ` on ${model.runtime}` : ''}`];
  if (display?.ms) parts.push(`${Math.round(display.ms)} ms`);
  if (display?.deepMs) parts.push(`detailed styles: MAEST (Discogs) ${Math.round(display.deepMs)} ms`);
  parts.push('runs in your browser; audio never leaves your device');
  return parts.join(' · ');
}

export default function App() {
  const {
    model, deepStatus, styleStatus, session, display, level, player, inputs, inputId, chooseInput, startMicrophone, startFile, stop,
  } = useGenreListener();
  const isActive = ['starting', 'listening', 'silent'].includes(session.status);

  return (
    <>
      <Aura families={display?.aura} />

      <header className="top">
        <div className="brand">SeeSound</div>
        <div className="phase">Prototype 0 · genre listening</div>
      </header>

      <main className="layout">
        <Stage model={model} session={session} shown={display?.headline ?? null} />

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
          <Meters level={level} gainDb={display?.gainDb ?? 0} music={display?.music} />
          <GenreList rows={display?.rows} isDetailed={display?.hasDeep} />
          <DeepNote status={deepStatus} />
          <JapanCard japanese={display?.japanese ?? null} isJapanese={display?.isJapanese ?? false} status={styleStatus} />
          <p className="foot">{footText(model, display)}</p>
        </aside>
      </main>
    </>
  );
}

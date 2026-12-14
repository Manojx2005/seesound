// Pipeline settings as sliders. Moving one re-scores instantly (the model is not re-run).
import { DEFAULT_CONFIG } from '../vision/pipeline.js';

export const SETTINGS = Object.freeze([
  { key: 'personThreshold', name: 'Person score ≥', help: 'Lower finds more people, and more false ones.' },
  { key: 'instrumentThreshold', name: 'Instrument score ≥', help: 'Lower finds more instruments, and more false ones.' },
  { key: 'nmsIou', name: 'Duplicate overlap (NMS)', help: 'Same-class boxes overlapping more than this are merged.' },
  { key: 'personExpand', name: 'Grow person box by', help: 'Lets a guitar neck sticking out still count.' },
  { key: 'minAssociation', name: 'Min. overlap to hold', help: 'How much an instrument must overlap a person to be theirs.' },
  { key: 'audienceLine', name: 'Audience line', help: 'People cut off by the bottom edge, starting below this height and holding no instrument, are audience. 1 = off.' },
  { key: 'belowStage', name: 'Below stage by', help: 'People with no instrument starting this many performer-heights below the highest instrument player are audience.' },
]);

function Slider({ id, name, help, value, onChange, max = 1 }) {
  return (
    <div className="slider">
      <label htmlFor={id}>{name} <output htmlFor={id}>{value.toFixed(2)}</output></label>
      <input id={id} type="range" min="0" max={max} step="0.01" value={value} onChange={(e) => onChange(Number(e.target.value))} />
      <p className="hint">{help}</p>
    </div>
  );
}

export function SettingsPanel({ config, matchIou, onConfig, onMatchIou, onReset }) {
  return (
    <section className="settings" aria-label="pipeline settings">
      <h2>Settings</h2>
      {SETTINGS.map((s) => (
        <Slider key={s.key} id={`set-${s.key}`} name={s.name} help={s.help} value={config[s.key]} onChange={(v) => onConfig({ ...config, [s.key]: v })} />
      ))}
      <Slider id="set-matchIou" name="Scoring: box overlap to count" help="For accuracy only: how well a box must fit the label (0.5 is standard)." value={matchIou} onChange={onMatchIou} />
      <button type="button" className="ghost" onClick={onReset} disabled={Object.keys(DEFAULT_CONFIG).every((k) => config[k] === DEFAULT_CONFIG[k]) && matchIou === 0.5}>Reset to defaults</button>
    </section>
  );
}

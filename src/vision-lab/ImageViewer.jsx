// One image with every stage drawn on top, switchable layer by layer, and the
// details needed to see where an answer went wrong.
import { PERSON } from '../vision/classes.js';
import { AUDIENCE_COLOR, ERROR_COLOR, GT_COLOR, classColor } from './colors.js';

export const LAYERS = Object.freeze([
  { id: 'labels', name: 'Labels (truth)' },
  { id: 'raw', name: '1 · All detections' },
  { id: 'deduped', name: '2 · After threshold + NMS' },
  { id: 'audience', name: '3 · Audience (removed)' },
  { id: 'performers', name: '4 · Performers' },
  { id: 'errors', name: 'Errors' },
]);

const pct = (v) => `${(v * 100).toFixed(0)}%`;

/** Largest frame that fits the column and FRAME_MAX_VH of the screen height, keeping the image's shape. */
export const FRAME_MAX_VH = 72;
export function frameStyle({ width, height }) {
  return { aspectRatio: `${width} / ${height}`, width: `min(100%, calc(${FRAME_MAX_VH}vh * ${width} / ${height}))` };
}

function Box({ box, color, dashed = false, width = 2, title, tag }) {
  const [x, y, w, h] = box;
  return (
    <g>
      <rect x={x * 100} y={y * 100} width={w * 100} height={h * 100} fill="none" stroke={color} strokeWidth={width} vectorEffect="non-scaling-stroke" strokeDasharray={dashed ? '6 4' : undefined}>
        <title>{title}</title>
      </rect>
      {tag && <text x={x * 100 + 0.4} y={y * 100 + 2.6} fill={color} className="box-tag">{tag}</text>}
    </g>
  );
}

function Overlay({ row, layers }) {
  const stages = row.result?.stages;
  const label = row.label;
  return (
    <svg className="overlay" viewBox="0 0 100 100" preserveAspectRatio="none" role="img" aria-label="detections drawn on the image">
      {layers.raw && stages?.normalized.map((d, i) => <Box key={`r${i}`} box={d.box} color={classColor(d.cls)} width={0.6} title={`${d.cls} ${pct(d.score)} (raw: "${d.label}")`} />)}
      {layers.deduped && stages?.deduped.map((d, i) => <Box key={`d${i}`} box={d.box} color={classColor(d.cls)} width={1.5} title={`${d.cls} ${pct(d.score)}`} tag={d.cls === PERSON ? undefined : `${d.cls} ${pct(d.score)}`} />)}
      {layers.audience && stages?.audience.map((a, i) => <Box key={`a${i}`} box={a.person.box} color={AUDIENCE_COLOR} dashed width={2} title={`audience: ${a.reason}`} tag="audience" />)}
      {layers.performers && stages?.performers.map((p) => (
        <Box key={`p${p.order}`} box={p.person.box} color={classColor(p.instrument?.cls ?? PERSON)} width={3}
          title={`#${p.order} ${p.instrument?.cls ?? 'no instrument'} · ${p.position} · association ${pct(p.association)}`}
          tag={`#${p.order} ${p.instrument?.cls ?? '—'} · ${p.position}`} />
      ))}
      {layers.labels && label?.performers.map((p, i) => (
        <g key={`g${i}`}>
          <Box box={p.box} color={GT_COLOR} dashed title={`truth: ${p.instrument ?? 'no instrument'}${p.position ? ` · ${p.position}` : ''}`} />
          {p.instrumentBox && <Box box={p.instrumentBox} color={GT_COLOR} dashed width={1} title={`truth: ${p.instrument}`} />}
        </g>
      ))}
      {layers.labels && label?.audience.map((box, i) => <Box key={`ga${i}`} box={box} color={GT_COLOR} dashed width={1} title="truth: audience" />)}
      {layers.labels && label?.looseInstruments.map((item, i) => <Box key={`l${i}`} box={item.box} color={GT_COLOR} dashed width={1} title={`truth: ${item.instrument} (nobody holds it)`} />)}
      {layers.errors && row.eval?.errors.map((e, i) => <Box key={`e${i}`} box={e.box} color={ERROR_COLOR} width={4} title={`${e.kind} [${e.cause}]`} />)}
    </svg>
  );
}

function StageCounts({ stages }) {
  const items = [
    ['raw', stages.normalized.length], ['dropped', stages.dropped.length], ['≥ threshold', stages.scored.length],
    ['after NMS', stages.deduped.length], ['audience removed', stages.audience.length], ['performers', stages.performers.length], ['loose instruments', stages.unassigned.length],
  ];
  return (
    <ol className="stage-counts" aria-label="detections left after each stage">
      {items.map(([name, n]) => <li key={name}><strong>{n}</strong> {name}</li>)}
    </ol>
  );
}

export function ImageViewer({ row, layers, onToggleLayer }) {
  if (!row) return <section className="viewer empty"><p>Pick images to start.</p></section>;
  const stages = row.result?.stages;
  return (
    <section className="viewer" aria-label={`image ${row.picture.path}`}>
      <div className="viewer-head">
        <h2>{row.picture.path}</h2>
        <fieldset className="layers">
          <legend className="sr-only">Layers</legend>
          {LAYERS.map((l) => (
            <label key={l.id} className="chip">
              <input type="checkbox" checked={layers[l.id]} onChange={() => onToggleLayer(l.id)} /> {l.name}
            </label>
          ))}
        </fieldset>
      </div>
      <div className="frame" style={frameStyle(row.picture)}>
        <img src={row.picture.url} alt="" />
        <Overlay row={row} layers={layers} />
      </div>
      {row.status === 'waiting' && <p className="hint">Not run yet: press “Run model”.</p>}
      {row.status === 'no-labels' && <p className="hint">Oracle mode needs labels for this image.</p>}
      {stages && <StageCounts stages={stages} />}
      {stages && (
        <table className="performers">
          <thead><tr><th>#</th><th>Position</th><th>Instrument</th><th>Inst. score</th><th>Person score</th><th>Association</th></tr></thead>
          <tbody>
            {stages.performers.map((p) => (
              <tr key={p.order}>
                <td>{p.order}</td><td>{p.position}</td><td>{p.instrument?.cls ?? '—'}</td>
                <td>{p.instrument ? pct(p.instrument.score) : '—'}</td><td>{pct(p.person.score)}</td><td>{pct(p.association)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
      {row.eval?.errors.length > 0 && (
        <ul className="errors" aria-label="errors in this image">
          {row.eval.errors.map((e, i) => (
            <li key={i}><span className="cause">{e.cause}</span> {e.kind}{e.expected ? ` · expected ${e.expected}` : ''}{e.got ? ` · got ${e.got}` : ''}</li>
          ))}
        </ul>
      )}
      {stages?.dropped.length > 0 && <p className="hint">Dropped before scoring: {stages.dropped.map((d) => `${d.label} (${d.reason})`).join(', ')}</p>}
    </section>
  );
}

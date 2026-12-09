// The accuracy numbers for every labelled image, and which stage the errors come from.
import { MISSED, NONE } from '../vision/eval/metrics.js';

const pct = (v) => (v === null || v === undefined ? '–' : `${(v * 100).toFixed(1)}%`);

function Stat({ name, value, detail, isMain = false }) {
  return (
    <div className={isMain ? 'stat main' : 'stat'}>
      <dt>{name}</dt>
      <dd><span className="value">{value}</span>{detail && <span className="detail">{detail}</span>}</dd>
    </div>
  );
}

function CauseBars({ causes }) {
  const entries = Object.entries(causes).sort((a, b) => b[1] - a[1]);
  if (entries.length === 0) return <p className="hint">No errors.</p>;
  const max = entries[0][1];
  return (
    <ul className="causes">
      {entries.map(([cause, n]) => (
        <li key={cause}>
          <span className="cause-name">{cause}</span>
          <span className="bar" style={{ '--w': n / max }} />
          <span className="cause-n">{n}</span>
        </li>
      ))}
    </ul>
  );
}

function Confusion({ confusion }) {
  const rows = Object.keys(confusion).sort();
  if (rows.length === 0) return null;
  const cols = [...new Set([...rows, ...Object.values(confusion).flatMap(Object.keys)])]
    .sort((a, b) => (a === MISSED) - (b === MISSED) || (a === NONE) - (b === NONE) || a.localeCompare(b));
  return (
    <div className="confusion-wrap">
      <table className="confusion">
        <caption>Instrument per performer: truth (rows) vs answer (columns)</caption>
        <thead><tr><th scope="col" /> {cols.map((c) => <th key={c} scope="col">{c}</th>)}</tr></thead>
        <tbody>
          {rows.map((r) => (
            <tr key={r}>
              <th scope="row">{r}</th>
              {cols.map((c) => {
                const n = confusion[r][c] ?? 0;
                const tone = n === 0 ? '' : r === c ? 'hit' : 'miss';
                return <td key={c} className={tone}>{n || ''}</td>;
              })}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

export function MetricsPanel({ run, labelledCount }) {
  const r = run.report;
  if (labelledCount === 0) {
    return <section className="metrics"><h2>Accuracy</h2><p className="hint">Load a labels file to measure accuracy. Without labels the lab still shows what it detects.</p></section>;
  }
  return (
    <section className="metrics" aria-label="accuracy">
      <h2>Accuracy <span className="hint">({r.images} labelled image{r.images === 1 ? '' : 's'}, {run.mode} mode)</span></h2>
      <dl className="stats">
        <Stat isMain name="Performer fully right" value={pct(r.endToEnd.accuracy)} detail={`${r.endToEnd.correct}/${r.endToEnd.total}`} />
        <Stat name="Person recall" value={pct(r.person.recall)} detail={`${r.person.tp} found, ${r.person.fn} missed`} />
        <Stat name="Person precision" value={pct(r.person.precision)} detail={`${r.person.fp} extra`} />
        <Stat name="Right instrument" value={pct(r.performerInstrument.accuracy)} detail="of found performers" />
        <Stat name="Right family" value={pct(r.performerInstrument.familyAccuracy)} detail="any guitar for a guitar" />
        <Stat name="Right position" value={pct(r.position.accuracy)} detail={`${r.position.correct}/${r.position.total}`} />
        {r.audience.labelled > 0 && <Stat name="Audience removed" value={pct(r.audience.removalRate)} detail={`${r.audience.removed}/${r.audience.labelled} labelled`} />}
        {run.speed && <Stat name="Model speed" value={`${Math.round(run.speed.meanMs)} ms`} detail={`${run.speed.fps.toFixed(1)} images/s, p95 ${Math.round(run.speed.p95Ms)} ms`} />}
        <Stat name="Count exact" value={pct(r.count.accuracy)} detail={`mean error ${r.count.meanAbsError?.toFixed(2) ?? '–'}`} />
        <Stat name="Instrument detection F1" value={pct(r.instrumentDetection.micro.f1)} detail={`${r.instrumentDetection.imagesUsed} images with boxes`} />
      </dl>
      <h3>Where errors come from</h3>
      <CauseBars causes={r.errorsByCause} />
      <Confusion confusion={r.performerInstrument.confusion} />
    </section>
  );
}

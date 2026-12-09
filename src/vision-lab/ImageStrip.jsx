// The picked images, with a badge for what each one needs or how it scored.
function badge(row) {
  if (row.status === 'waiting') return { text: 'not run', tone: 'idle' };
  if (row.status === 'no-labels') return { text: 'no labels', tone: 'idle' };
  if (!row.eval) return { text: `${row.result.sceneFrame.performers.length} found`, tone: 'idle' };
  const n = row.eval.errors.length;
  return n === 0 ? { text: 'all right', tone: 'ok' } : { text: `${n} error${n === 1 ? '' : 's'}`, tone: 'bad' };
}

export function ImageStrip({ rows, selected, onSelect, showOnlyErrors, onShowOnlyErrors }) {
  const visible = showOnlyErrors ? rows.filter((r) => r.eval?.errors.length > 0) : rows;
  return (
    <nav className="strip" aria-label="images">
      <label className="chip"><input type="checkbox" checked={showOnlyErrors} onChange={(e) => onShowOnlyErrors(e.target.checked)} /> Only images with errors</label>
      <ul>
        {visible.map((row) => {
          const b = badge(row);
          return (
            <li key={row.picture.path}>
              <button type="button" aria-current={row.picture.path === selected ? 'true' : undefined} onClick={() => onSelect(row.picture.path)}>
                <img src={row.picture.url} alt="" />
                <span className="name">{row.picture.path}</span>
                <span className={`badge ${b.tone}`}>{b.text}</span>
              </button>
            </li>
          );
        })}
      </ul>
      {visible.length === 0 && <p className="hint">{rows.length ? 'No images with errors.' : 'No images yet.'}</p>}
    </nav>
  );
}

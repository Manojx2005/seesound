const STYLES_SHOWN = 3;
const percent = (value) => `${Math.round(value * 100)}%`;
const clamp01 = (value) => Math.min(1, Math.max(0, value));

function hintFor(japan, status) {
  if (status === 'error') return 'Japanese-style detection couldn’t load. Genres still work.';
  if (!japan) return status === 'loading' ? 'Loading the Japanese-style model (about 34 MB)…' : 'Appears with the genre scores.';
  return null;
}

/** "Is it Japanese?" meter plus the most likely Japanese styles. */
export function JapanCard({ japan, status }) {
  const hint = hintFor(japan, status);
  return (
    <section className="japan" aria-label="Japanese music">
      <h2 className="list-title">Japanese music</h2>
      {hint && <p className="empty-note">{hint}</p>}
      {japan && (
        <>
          <div className="meter">
            <span>Is it Japanese?</span>
            <div className="track"><div className="fill japan-fill" style={{ transform: `scaleX(${clamp01(japan.japanese)})` }} /></div>
            <b>{percent(japan.japanese)}</b>
          </div>
          {japan.isJapanese && (
            <ol className="styles">
              {japan.ranked.slice(0, STYLES_SHOWN).map((style) => (
                <li key={style.id}><span>{style.label}</span><b>{percent(style.share)}</b></li>
              ))}
            </ol>
          )}
        </>
      )}
    </section>
  );
}

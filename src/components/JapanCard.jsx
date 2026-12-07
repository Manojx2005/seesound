const STYLES_SHOWN = 3;
const percent = (value) => `${Math.round(value * 100)}%`;
const clamp01 = (value) => Math.min(1, Math.max(0, value));

function hintFor(japanese, status) {
  if (japanese) return null;
  if (status === 'error') return 'Japanese-style detection couldn’t load. Genres still work.';
  return status === 'loading' ? 'Loading the Japanese-style model (about 34 MB)…' : 'Appears with the genre scores.';
}

/**
 * "Is it Japanese?" meter plus the likely style.
 * japanese: fused CLAP + MAEST verdict ({ japanese, top, ranked, source }); isJapanese: steady on/off.
 */
export function JapanCard({ japanese, isJapanese, status }) {
  const hint = hintFor(japanese, status);
  const styles = japanese?.source === 'MAEST'
    ? [{ id: 'maest', label: japanese.top.label, share: null }]
    : (japanese?.ranked ?? []).slice(0, STYLES_SHOWN);
  return (
    <section className="japan" aria-label="Japanese music">
      <h2 className="list-title">Japanese music</h2>
      {hint && <p className="empty-note">{hint}</p>}
      {japanese && (
        <>
          <div className="meter">
            <span>Is it Japanese?</span>
            <div className="track"><div className="fill japan-fill" style={{ transform: `scaleX(${clamp01(japanese.japanese)})` }} /></div>
            <b>{percent(japanese.japanese)}</b>
          </div>
          {isJapanese && (
            <ol className="styles">
              {styles.map((style) => (
                <li key={style.id}><span>{style.label}</span><b>{style.share === null ? japanese.source : percent(style.share)}</b></li>
              ))}
            </ol>
          )}
        </>
      )}
    </section>
  );
}

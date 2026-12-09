import { headline, statusLine } from '../ui/copy.js';
import { useLang } from '../ui/i18n/index.js';

/** shown: the steady headline from the listener (or null before the first result). */
export function Stage({ model, session, shown, children = null }) {
  useLang();
  const status = statusLine(model, session);
  const { title, subtitle, color } = shown ?? headline(null, session);
  const progress = model.total > 0 ? Math.min(1, model.loaded / model.total) : 0;

  return (
    <section className="stage" aria-labelledby="family">
      <p className="status" data-tone={status.tone} role="status">{status.text}</p>
      <h1 className="family" id="family" style={{ color: color ?? 'var(--ink)' }}>{title}</h1>
      <p className="subgenre">{subtitle}</p>
      {children}
      {model.status === 'loading' && (
        <div className="progress"><div className="progress-fill" style={{ transform: `scaleX(${progress})` }} /></div>
      )}
    </section>
  );
}

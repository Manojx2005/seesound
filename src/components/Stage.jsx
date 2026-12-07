import { headline, statusLine } from '../ui/copy.js';

export function Stage({ model, session, summary, japan = null }) {
  const status = statusLine(model, session);
  const { title, subtitle, color } = headline(summary, session, japan);
  const progress = model.total > 0 ? Math.min(1, model.loaded / model.total) : 0;

  return (
    <section className="stage" aria-labelledby="family">
      <p className="status" data-tone={status.tone} role="status">{status.text}</p>
      <h1 className="family" id="family" style={{ color: color ?? 'var(--ink)' }}>{title}</h1>
      <p className="subgenre">{subtitle}</p>
      {model.status === 'loading' && (
        <div className="progress"><div className="progress-fill" style={{ transform: `scaleX(${progress})` }} /></div>
      )}
    </section>
  );
}

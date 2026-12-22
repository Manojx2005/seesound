import { useEffect, useRef, useState } from 'react';
import { downloadFile } from '../components/inspector/download.js';
import { createFrameRecorder, sessionCsv, sessionJson } from './recording.js';
import { t, useLang } from '../ui/i18n/index.js';

export function FrameRecorder({ store, saveFile = downloadFile }) {
  useLang();
  const recording = useRef(null);
  const detach = useRef(null);
  const [consent, setConsent] = useState(false);
  const [active, setActive] = useState(false);
  const [count, setCount] = useState(0);

  useEffect(() => () => detach.current?.(), []);

  function start() {
    recording.current = createFrameRecorder();
    setCount(0);
    setActive(true);
    detach.current = store.subscribe(() => {
      recording.current.push(store.snapshot().at(-1));
      setCount(recording.current.count());
    });
  }

  function stop() {
    detach.current?.();
    detach.current = null;
    setActive(false);
  }

  function save(format) {
    const session = recording.current.snapshot();
    const csv = format === 'csv';
    saveFile('seesound-lens-' + session.date + '.' + format,
      csv ? 'text/csv;charset=utf-8' : 'application/json', csv ? sessionCsv(session) : sessionJson(session));
  }

  return <section className="lab-card" aria-labelledby="lab-recorder-heading">
    <h2 id="lab-recorder-heading">{t('recorder.title')}</h2>
    <p>{t('recorder.note')}</p>
    <label className="switch-row lab-consent">
      <span>{t('recorder.consent')}</span>
      <input type="checkbox" role="switch" checked={consent} onChange={(event) => {
        setConsent(event.target.checked);
        if (!event.target.checked && active) stop();
      }} />
    </label>
    <div className="lab-actions">
      <button type="button" className="lens-button" disabled={!consent && !active} onClick={active ? stop : start}>
        {active ? t('recorder.stop') : t('recorder.start')}
      </button>
      <button type="button" className="lens-button" disabled={!count} onClick={() => save('json')}>{t('recorder.saveJson')}</button>
      <button type="button" className="lens-button" disabled={!count} onClick={() => save('csv')}>{t('recorder.saveCsv')}</button>
    </div>
    <p className="lab-inline-status">{active ? t('recorder.recording') : t('recorder.frames')} · {count}</p>
  </section>;
}

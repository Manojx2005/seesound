import { useEffect, useRef, useState } from 'react';
import { downloadFile } from '../components/inspector/download.js';
import { createFrameRecorder, sessionCsv, sessionJson } from './recording.js';

export function FrameRecorder({ store, saveFile = downloadFile }) {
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

  return <section className="panel lab-card" aria-labelledby="lab-recorder-heading">
    <h2 id="lab-recorder-heading">Parameter recorder</h2>
    <p>Record the readings shown in Sound details. The exported file contains values and timestamps.</p>
    <label className="lab-consent">
      <input type="checkbox" checked={consent} onChange={(event) => {
        setConsent(event.target.checked);
        if (!event.target.checked && active) stop();
      }} />
      I have consent to record parameter values for this session
    </label>
    <div className="lab-actions">
      <button type="button" className="lens-button" disabled={!consent && !active} onClick={active ? stop : start}>
        {active ? 'Stop recording' : 'Start recording'}
      </button>
      <button type="button" className="lens-button" disabled={!count} onClick={() => save('json')}>Save JSON</button>
      <button type="button" className="lens-button" disabled={!count} onClick={() => save('csv')}>Save CSV</button>
    </div>
    <p className="lab-inline-status">{active ? 'Recording' : 'Frames recorded'} · {count}</p>
  </section>;
}

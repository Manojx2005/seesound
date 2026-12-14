// Vision test lab: run the performer + instrument pipeline on still images,
// see every stage drawn on the picture, and measure accuracy against labels.
import { useMemo, useState } from 'react';
import { DEFAULT_MODEL_ID, DETECTOR_MODELS, DEVICES } from '../vision/models.js';
import { parseAnnotations } from '../vision/eval/annotations.js';
import { findPickedFile, toAnnotationDraft } from '../vision/eval/draft.js';
import { formatReport } from '../vision/eval/report.js';
import { DEFAULT_MATCH_IOU, makeRawCache, readRawCache } from '../vision/eval/runEval.js';
import { DEFAULT_CONFIG } from '../vision/pipeline.js';
import { ImageStrip } from './ImageStrip.jsx';
import { ImageViewer, LAYERS } from './ImageViewer.jsx';
import { MetricsPanel } from './MetricsPanel.jsx';
import { SettingsPanel } from './SettingsPanel.jsx';
import { download, loadPictures, readJsonFile } from './files.js';
import { buildLabRun } from './labModel.js';
import { useDetector } from './useDetector.js';

const ALL_LAYERS_ON = Object.fromEntries(LAYERS.map((l) => [l.id, l.id !== 'raw']));
const NO_LABELS = { images: [], errors: [], warnings: [], name: null };

function ModelStatus({ model }) {
  if (model.status === 'loading') {
    const share = model.total ? ` ${Math.round((model.loaded / model.total) * 100)}%` : '';
    return <span className="status" role="status">Downloading model…{share}</span>;
  }
  if (model.status === 'ready') return <span className="status ok" role="status">Model ready</span>;
  if (model.status === 'error') return <span className="status bad" role="alert">{model.error}</span>;
  return <span className="status" role="status">Model not loaded</span>;
}

export function VisionLab() {
  const { model, load, detect } = useDetector();
  const [pictures, setPictures] = useState([]);
  const [labels, setLabels] = useState(NO_LABELS);
  const [rawCache, setRawCache] = useState({ modelId: null, images: {} });
  const [modelId, setModelId] = useState(DEFAULT_MODEL_ID);
  const [device, setDevice] = useState('wasm');
  const [mode, setMode] = useState('model');
  const [config, setConfig] = useState(DEFAULT_CONFIG);
  const [matchIou, setMatchIou] = useState(DEFAULT_MATCH_IOU);
  const [selected, setSelected] = useState(null);
  const [layers, setLayers] = useState(ALL_LAYERS_ON);
  const [showOnlyErrors, setShowOnlyErrors] = useState(false);
  const [progress, setProgress] = useState(null);
  const [notice, setNotice] = useState(null);

  const lab = useMemo(() => buildLabRun({ pictures, labels: labels.images, rawCache: rawCache.images, mode, config, matchIou }), [pictures, labels, rawCache, mode, config, matchIou]);
  const selectedRow = lab.rows.find((r) => r.picture.path === selected) ?? lab.rows[0] ?? null;
  const labelledCount = lab.rows.filter((r) => r.eval).length;
  const isRunning = progress !== null;
  const isLoaded = model.status === 'ready' && model.modelId === modelId && model.device === device;

  async function handlePictures(event) {
    const { pictures: picked, skipped } = await loadPictures([...event.target.files]);
    event.target.value = '';
    setPictures((prev) => [...prev.filter((p) => !picked.some((n) => n.path === p.path)), ...picked]);
    setNotice(skipped.length ? `Skipped (not an image): ${skipped.join(', ')}` : null);
  }

  async function handleLabels(event) {
    const [file] = event.target.files;
    event.target.value = '';
    if (!file) return;
    try {
      setLabels({ ...parseAnnotations(await readJsonFile(file)), name: file.name });
    } catch (error) {
      setLabels({ ...NO_LABELS, errors: [error.message], name: file.name });
    }
  }

  async function handleRawImport(event) {
    const [file] = event.target.files;
    event.target.value = '';
    if (!file) return;
    try {
      const cache = readRawCache(await readJsonFile(file));
      const paths = pictures.map((p) => p.path);
      const images = Object.fromEntries(Object.entries(cache.images).map(([key, entry]) => [findPickedFile(key, paths) ?? key, entry]));
      setRawCache({ modelId: cache.modelId, images });
      if (DETECTOR_MODELS.some((m) => m.id === cache.modelId)) setModelId(cache.modelId);
      setNotice(`Loaded saved model output for ${Object.keys(images).length} image(s) from ${cache.modelId}.`);
    } catch (error) {
      setNotice(error.message);
    }
  }

  async function handleRunModel() {
    if (!isLoaded) { load(modelId, device); return; }
    const reuse = rawCache.modelId === modelId ? rawCache.images : {};
    const todo = pictures.filter((p) => !reuse[p.path]);
    setRawCache({ modelId, images: reuse });
    const failed = [];
    for (const [i, picture] of todo.entries()) {
      setProgress({ done: i, total: todo.length });
      try {
        const { width, height, raw, ms } = await detect(picture.blob);
        setRawCache((prev) => ({ ...prev, images: { ...prev.images, [picture.path]: { width, height, raw, ms } } }));
      } catch (error) {
        failed.push(`${picture.path}: ${error.message}`);
      }
    }
    setProgress(null);
    setNotice(failed.length ? `Failed: ${failed.join('; ')}` : null);
  }

  const resultsWithOutput = lab.rows.filter((r) => r.result);
  const runLabel = isLoaded ? 'Run model on new images' : 'Load model';

  return (
    <div className="lab">
      <header className="lab-head">
        <div>
          <p className="kicker">SeeSound · vision test build</p>
          <h1>Who plays what, where</h1>
        </div>
        <div className="toolbar">
          <label className="file-button">Add images<input type="file" accept="image/*" multiple onChange={handlePictures} /></label>
          <label className="file-button">Add folder<input type="file" webkitdirectory="" multiple onChange={handlePictures} /></label>
          <label className="file-button">Labels JSON<input type="file" accept="application/json,.json" onChange={handleLabels} /></label>
          <select aria-label="Detector model" value={modelId} onChange={(e) => setModelId(e.target.value)} disabled={isRunning}>
            {DETECTOR_MODELS.map((m) => <option key={m.id} value={m.id}>{m.label}</option>)}
          </select>
          <select aria-label="Run on" value={device} onChange={(e) => setDevice(e.target.value)} disabled={isRunning}>
            {DEVICES.map((d) => <option key={d.id} value={d.id}>{d.label}</option>)}
          </select>
          <button type="button" onClick={handleRunModel} disabled={isRunning || model.status === 'loading' || (isLoaded && pictures.length === 0)}>{runLabel}</button>
          <div className="segmented" role="radiogroup" aria-label="Detections from">
            {[['model', 'Model'], ['oracle', 'Oracle (labels)']].map(([value, name]) => (
              <label key={value} className={mode === value ? 'on' : ''}><input type="radio" name="mode" value={value} checked={mode === value} onChange={() => setMode(value)} />{name}</label>
            ))}
          </div>
        </div>
        <div className="toolbar secondary">
          <ModelStatus model={model} />
          {isRunning && <span className="status" role="status">Detecting {progress.done + 1}/{progress.total}…</span>}
          <label className="file-button ghost">Load saved output<input type="file" accept="application/json,.json" onChange={handleRawImport} /></label>
          <button type="button" className="ghost" disabled={Object.keys(rawCache.images).length === 0} onClick={() => download('vision-raw.json', JSON.stringify(makeRawCache(rawCache.modelId, Object.entries(rawCache.images))))}>Save model output</button>
          <button type="button" className="ghost" disabled={resultsWithOutput.length === 0} onClick={() => download('vision-labels-draft.json', JSON.stringify(toAnnotationDraft(resultsWithOutput.map((r) => ({ file: r.picture.path, stages: r.result.stages }))), null, 2))}>Answers → labels draft</button>
          <button type="button" className="ghost" disabled={labelledCount === 0} onClick={() => download('vision-report.md', formatReport(lab.run, { modelId: mode === 'model' ? rawCache.modelId : undefined, date: new Date().toISOString() }), 'text/markdown')}>Download report</button>
        </div>
        {labels.name && (
          <p className={labels.errors.length ? 'notice bad' : 'notice'}>
            {labels.name}: {labels.errors.length ? `${labels.errors.length} problem(s), not used` : `${labels.images.length} labelled image(s)`}
            {lab.unmatchedLabels.length > 0 && ` · ${lab.unmatchedLabels.length} label(s) have no matching picked image`}
          </p>
        )}
        {[...labels.errors, ...labels.warnings].length > 0 && <ul className="notice-list">{[...labels.errors, ...labels.warnings].map((m) => <li key={m}>{m}</li>)}</ul>}
        {notice && <p className="notice">{notice}</p>}
      </header>

      <main className="lab-body">
        <ImageStrip rows={lab.rows} selected={selectedRow?.picture.path} onSelect={setSelected} showOnlyErrors={showOnlyErrors} onShowOnlyErrors={setShowOnlyErrors} />
        <ImageViewer row={selectedRow} layers={layers} onToggleLayer={(id) => setLayers((l) => ({ ...l, [id]: !l[id] }))} />
        <aside className="side">
          <MetricsPanel run={lab.run} labelledCount={labelledCount} />
          <SettingsPanel config={config} matchIou={matchIou} onConfig={setConfig} onMatchIou={setMatchIou} onReset={() => { setConfig(DEFAULT_CONFIG); setMatchIou(DEFAULT_MATCH_IOU); }} />
        </aside>
      </main>
    </div>
  );
}

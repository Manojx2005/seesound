// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { PERSON } from '../src/vision/classes.js';
import { findPickedFile, toAnnotationDraft } from '../src/vision/eval/draft.js';
import { parseAnnotations } from '../src/vision/eval/annotations.js';
import { DEFAULT_CONFIG, runPipeline } from '../src/vision/pipeline.js';
import { ImageStrip } from '../src/vision-lab/ImageStrip.jsx';
import { ImageViewer, LAYERS } from '../src/vision-lab/ImageViewer.jsx';
import { MetricsPanel } from '../src/vision-lab/MetricsPanel.jsx';
import { SettingsPanel } from '../src/vision-lab/SettingsPanel.jsx';
import { classColor } from '../src/vision-lab/colors.js';
import { buildLabRun } from '../src/vision-lab/labModel.js';
import { BAND_IMAGE, SIZE, rawDet } from './fixtures/visionScene.js';

const detector = { model: { status: 'ready', modelId: 'Xenova/owlvit-base-patch32', device: 'wasm', loaded: 0, total: 0, error: null }, load: vi.fn(), detect: vi.fn() };
vi.mock('../src/vision-lab/useDetector.js', () => ({ useDetector: () => detector }));
vi.mock('../src/vision-lab/files.js', async (original) => ({
  ...(await original()),
  loadPictures: vi.fn(async (files) => ({
    pictures: files.filter((f) => f.type.startsWith('image/')).map((f) => ({ path: f.name, blob: f, url: `blob:${f.name}`, width: SIZE.width, height: SIZE.height })),
    skipped: files.filter((f) => !f.type.startsWith('image/')).map((f) => f.name),
  })),
  download: vi.fn(),
}));
const { VisionLab } = await import('../src/vision-lab/VisionLab.jsx');
const files = await import('../src/vision-lab/files.js');

afterEach(cleanup);
beforeEach(() => vi.clearAllMocks());

const goodRaw = () => [
  ...BAND_IMAGE.performers.map((p) => rawDet(PERSON, 0.4, p.box)),
  ...BAND_IMAGE.performers.map((p) => rawDet(p.instrument, 0.3, p.instrumentBox)),
];
const picture = (path) => ({ path, url: `blob:${path}`, width: SIZE.width, height: SIZE.height });
const labelsOf = (...images) => parseAnnotations({ version: 1, images }).images;
const LAYERS_ON = Object.fromEntries(LAYERS.map((l) => [l.id, true]));

describe('findPickedFile', () => {
  const paths = ['gig01/a.jpg', 'shots\\gig02\\b.jpg', 'c.jpg', 'x/d.jpg', 'y/d.jpg'];
  test.each([
    ['gig01/a.jpg', 'gig01/a.jpg'],
    ['gig02/b.jpg', 'shots\\gig02\\b.jpg'],
    ['./c.jpg', 'c.jpg'],
    ['other/c.jpg', 'c.jpg'],
    ['x/d.jpg', 'x/d.jpg'],
    ['d.jpg', null],
    ['zzz.jpg', null],
  ])('%s → %s', (label, expected) => expect(findPickedFile(label, paths)).toBe(expected));
});

describe('toAnnotationDraft', () => {
  test('turns answers into a labels file that passes validation', () => {
    const raw = [...goodRaw(), rawDet('Microphone', 0.3, [0.5, 0.0, 0.03, 0.1])];
    const draft = toAnnotationDraft([{ file: 'band.jpg', stages: runPipeline(raw, SIZE, DEFAULT_CONFIG).stages }]);
    const parsed = parseAnnotations(draft);
    expect(parsed.errors).toEqual([]);
    expect(draft.images[0].performers.map((p) => [p.instrument, p.position])).toEqual([['Electric guitar', 'left'], ['Drum kit', 'center'], ['Bass guitar', 'right']]);
    expect(draft.images[0].looseInstruments).toEqual([{ instrument: 'Microphone', box: [0.5, 0, 0.03, 0.1] }]);
  });
});

describe('buildLabRun', () => {
  const base = { mode: 'model', config: DEFAULT_CONFIG, matchIou: 0.5 };

  test('scores labelled images, shows unlabelled ones, and waits for missing output', () => {
    const lab = buildLabRun({
      ...base,
      pictures: [picture('band.jpg'), picture('free.jpg'), picture('new.jpg')],
      labels: labelsOf({ ...BAND_IMAGE, file: 'band.jpg' }, { file: 'elsewhere.jpg', performers: [] }),
      rawCache: { 'band.jpg': { ...SIZE, raw: goodRaw() }, 'free.jpg': { ...SIZE, raw: goodRaw() } },
    });
    expect(lab.rows.map((r) => [r.status, Boolean(r.eval)])).toEqual([['ready', true], ['ready', false], ['waiting', false]]);
    expect(lab.rows[1].result.sceneFrame.performers).toHaveLength(3);
    expect(lab.unmatchedLabels).toEqual(['elsewhere.jpg']);
    expect(lab.run.report.endToEnd.accuracy).toBe(1);
  });

  test('oracle mode needs labels, not model output', () => {
    const lab = buildLabRun({ ...base, mode: 'oracle', pictures: [picture('band.jpg'), picture('free.jpg')], labels: labelsOf({ ...BAND_IMAGE, file: 'band.jpg' }), rawCache: {} });
    expect(lab.rows.map((r) => r.status)).toEqual(['ready', 'no-labels']);
    expect(lab.run.report.endToEnd.accuracy).toBe(1);
  });
});

describe('lab components', () => {
  const lab = buildLabRun({
    mode: 'model', config: DEFAULT_CONFIG, matchIou: 0.5,
    pictures: [picture('band.jpg'), picture('bad.jpg'), picture('free.jpg'), picture('new.jpg')],
    labels: labelsOf({ ...BAND_IMAGE, file: 'band.jpg' }, { ...BAND_IMAGE, file: 'bad.jpg' }),
    rawCache: {
      'band.jpg': { ...SIZE, raw: goodRaw() },
      'bad.jpg': { ...SIZE, raw: [...goodRaw().filter((d) => d.label !== 'Electric guitar'), { label: 'kazoo', score: 1, box: { xmin: 0, ymin: 0, xmax: 1, ymax: 1 } }] },
      'free.jpg': { ...SIZE, raw: goodRaw() },
    },
  });

  test('the viewer draws every layer and lists performers, errors and dropped labels', () => {
    const { container } = render(<ImageViewer row={lab.rows[1]} layers={LAYERS_ON} onToggleLayer={() => {}} />);
    expect(container.querySelectorAll('rect').length).toBeGreaterThan(10);
    expect(screen.getByLabelText('errors in this image').textContent).toMatch(/detector.*wrong-instrument.*expected Electric guitar/);
    expect(screen.getByText(/Dropped before scoring: kazoo \(unknown label\)/)).toBeTruthy();
    expect(within(screen.getByRole('table')).getAllByRole('row')).toHaveLength(4);
  });

  test('layer toggles call back, and empty / waiting states explain themselves', () => {
    const onToggle = vi.fn();
    render(<ImageViewer row={lab.rows[3]} layers={LAYERS_ON} onToggleLayer={onToggle} />);
    fireEvent.click(screen.getByLabelText(/Labels \(truth\)/));
    expect(onToggle).toHaveBeenCalledWith('labels');
    expect(screen.getByText(/Not run yet/)).toBeTruthy();
    cleanup();
    render(<ImageViewer row={null} layers={LAYERS_ON} onToggleLayer={onToggle} />);
    expect(screen.getByText('Pick images to start.')).toBeTruthy();
    cleanup();
    render(<ImageViewer row={{ picture: picture('x.jpg'), status: 'no-labels', result: null, eval: null, label: null }} layers={LAYERS_ON} onToggleLayer={onToggle} />);
    expect(screen.getByText(/Oracle mode needs labels/)).toBeTruthy();
  });

  test('the strip badges each image and can hide good ones', () => {
    const onSelect = vi.fn();
    const { rerender } = render(<ImageStrip rows={lab.rows} selected="band.jpg" onSelect={onSelect} showOnlyErrors={false} onShowOnlyErrors={() => {}} />);
    expect(screen.getAllByRole('button').map((b) => b.textContent)).toEqual(['band.jpgall right', 'bad.jpg1 error', 'free.jpg3 found', 'new.jpgnot run']);
    fireEvent.click(screen.getAllByRole('button')[1]);
    expect(onSelect).toHaveBeenCalledWith('bad.jpg');
    rerender(<ImageStrip rows={lab.rows} selected="band.jpg" onSelect={onSelect} showOnlyErrors onShowOnlyErrors={() => {}} />);
    expect(screen.getAllByRole('button')).toHaveLength(1);
    rerender(<ImageStrip rows={[]} selected={null} onSelect={onSelect} showOnlyErrors onShowOnlyErrors={() => {}} />);
    expect(screen.getByText('No images yet.')).toBeTruthy();
  });

  test('metrics show the headline score, causes and confusion; or ask for labels', () => {
    render(<MetricsPanel run={lab.run} labelledCount={2} />);
    expect(screen.getByText('Performer fully right').closest('.stat').textContent).toMatch(/83\.3%5\/6/);
    expect(screen.getByText('detector')).toBeTruthy();
    expect(screen.getByRole('table').querySelectorAll('td.miss')).toHaveLength(1);
    cleanup();
    render(<MetricsPanel run={lab.run} labelledCount={0} />);
    expect(screen.getByText(/Load a labels file/)).toBeTruthy();
  });

  test('settings sliders report new values and reset', () => {
    const onConfig = vi.fn();
    const onReset = vi.fn();
    render(<SettingsPanel config={{ ...DEFAULT_CONFIG, nmsIou: 0.3 }} matchIou={0.5} onConfig={onConfig} onMatchIou={() => {}} onReset={onReset} />);
    fireEvent.change(screen.getByRole('slider', { name: /Person score/ }), { target: { value: '0.25' } });
    expect(onConfig).toHaveBeenCalledWith({ ...DEFAULT_CONFIG, nmsIou: 0.3, personThreshold: 0.25 });
    fireEvent.click(screen.getByText('Reset to defaults'));
    expect(onReset).toHaveBeenCalled();
  });

  test('class colours are distinct, with fallbacks', () => {
    expect(classColor('Violin')).not.toBe(classColor('Cello'));
    expect(classColor(PERSON)).toMatch(/^#/);
    expect(classColor('Kazoo')).toBe('#888');
  });
});

describe('VisionLab', () => {
  const file = (name, body = '', type = 'image/jpeg') => new File([body], name, { type });

  test('picks images, runs the model, loads labels and scores them', async () => {
    detector.detect.mockResolvedValue({ ...SIZE, raw: goodRaw(), ms: 5 });
    render(<VisionLab />);
    fireEvent.change(screen.getByLabelText('Add images'), { target: { files: [file('band.jpg'), file('notes.txt', '', 'text/plain')] } });
    await screen.findByText(/Skipped \(not an image\): notes\.txt/);
    fireEvent.click(screen.getByText('Run model on new images'));
    await screen.findByText('3 found');
    expect(detector.detect).toHaveBeenCalledTimes(1);

    fireEvent.change(screen.getByLabelText('Labels JSON'), { target: { files: [file('labels.json', JSON.stringify({ version: 1, images: [{ ...BAND_IMAGE, file: 'band.jpg' }] }), 'application/json')] } });
    await screen.findByText(/labels\.json: 1 labelled image/);
    expect(screen.getByText('all right')).toBeTruthy();
    expect(screen.getByText('Performer fully right').closest('.stat').textContent).toMatch(/100\.0%/);

    fireEvent.click(screen.getByText('Download report'));
    expect(files.download).toHaveBeenCalledWith('vision-report.md', expect.stringMatching(/Performer fully right/), 'text/markdown');
    fireEvent.click(screen.getByText('Save model output'));
    expect(JSON.parse(files.download.mock.calls[1][1]).images['band.jpg'].raw).toHaveLength(6);
    fireEvent.click(screen.getByText('Answers → labels draft'));
    expect(JSON.parse(files.download.mock.calls[2][1]).images[0].file).toBe('band.jpg');

    fireEvent.click(screen.getByText('Oracle (labels)'));
    expect(screen.getByText(/oracle mode/)).toBeTruthy();
  });

  test('reports a broken labels file and a failing detection', async () => {
    detector.detect.mockRejectedValue(new Error('out of memory'));
    render(<VisionLab />);
    fireEvent.change(screen.getByLabelText('Labels JSON'), { target: { files: [file('bad.json', '{ nope', 'application/json')] } });
    await screen.findByText(/bad\.json is not valid JSON/);
    fireEvent.change(screen.getByLabelText('Add images'), { target: { files: [file('a.jpg')] } });
    await screen.findByText('not run');
    fireEvent.click(screen.getByText('Run model on new images'));
    await screen.findByText(/Failed: a\.jpg: out of memory/);
  });

  test('loads saved model output, matching its paths to the picked images', async () => {
    render(<VisionLab />);
    fireEvent.change(screen.getByLabelText('Add images'), { target: { files: [file('band.jpg')] } });
    await screen.findByText('not run');
    const cache = { version: 1, modelId: 'Xenova/owlvit-base-patch16', images: { 'gig/band.jpg': { ...SIZE, raw: goodRaw() } } };
    fireEvent.change(screen.getByLabelText('Load saved output'), { target: { files: [file('raw.json', JSON.stringify(cache), 'application/json')] } });
    await screen.findByText('3 found');
    expect(screen.getByLabelText('Detector model').value).toBe('Xenova/owlvit-base-patch16');
    fireEvent.click(screen.getByText('Load model'));
    expect(detector.load).toHaveBeenCalledWith('Xenova/owlvit-base-patch16', 'wasm');
    fireEvent.change(screen.getByLabelText('Load saved output'), { target: { files: [file('raw.json', '{"version":3}', 'application/json')] } });
    await screen.findByText(/raw cache "version" must be 1/);
  });
});

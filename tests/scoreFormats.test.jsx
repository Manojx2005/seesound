// @vitest-environment jsdom
// Opening a score from a PDF, photos and MuseScore files.
import AdmZip from 'adm-zip';
import { cleanup, fireEvent, render, renderHook, screen, act, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, test, vi } from 'vitest';
import { readPdf, titleOf } from '../src/score/pdf/readPdf.js';
import { findSystems } from '../src/score/pdf/staves.js';
import { cutPage, findStaves } from '../src/score/photo/pageImage.js';
import { loadModels, MODELS } from '../src/score/photo/models.js';
import { readPictures } from '../src/score/photo/readPictures.js';
import { readSymbols } from '../src/score/photo/readSymbols.js';
import { createStaffReader } from '../src/score/photo/staffReader.js';
import { END, LIFTS, PITCHES, RHYTHMS, SLURS } from '../src/score/photo/symbols.js';
import { joinSystems } from '../src/score/pdf/joinPages.js';
import { readScore } from '../src/score/readScore.js';
import { ScoreSheet } from '../src/score/ScoreSheet.jsx';
import { guessSound } from '../src/score/soundsAs.js';
import { useScorePractice } from '../src/score/useScorePractice.js';

afterEach(() => { cleanup(); vi.unstubAllGlobals(); });
const midisOf = (steps) => steps.map(({ notes }) => notes.map(({ midi }) => midi));

describe('MuseScore files', () => {
  const chord = (pitch, tpc, more = '', type = 'quarter') => `<Chord><durationType>${type}</durationType><Note>${more}<pitch>${pitch}</pitch><tpc>${tpc}</tpc></Note></Chord>`;
  const tie = (way) => `<Spanner type="Tie"><${way}><location/></${way}></Spanner>`;
  const mscx = (measures, part = '') => `<?xml version="1.0"?><museScore version="4.20"><Score><metaTag name="workTitle">Test</metaTag><Part><Staff id="1"/><trackName>Flute</trackName><Instrument><longName>Flute</longName>${part}</Instrument></Part>
    <Staff id="1">${measures.map((m) => `<Measure><voice>${m}</voice></Measure>`).join('')}</Staff></Score></museScore>`;

  test('reads notes, ties, tuplets and spelling, in a ZIP or not', async () => {
    const xml = mscx([
      `<TimeSig><sigN>3</sigN><sigD>4</sigD></TimeSig>${chord(61, 21)}<Tuplet><normalNotes>2</normalNotes><actualNotes>3</actualNotes></Tuplet>${chord(62, 16, '', 'eighth').repeat(3)}<endTuplet/>${chord(63, 11, tie('next'))}`,
      `${chord(63, 11, tie('prev'))}<Rest><durationType>quarter</durationType></Rest><Chord><acciaccatura/><durationType>eighth</durationType><Note><pitch>60</pitch><tpc>14</tpc></Note></Chord>${chord(60, 14)}`,
    ]);
    const zip = new AdmZip();
    zip.addFile('score.mscx', Buffer.from(xml));
    for (const file of [new File([xml], 'a.mscx'), new File([zip.toBuffer()], 'a.mscz')]) {
      const { title, isPrinted, parts: [part] } = await readScore([file]);
      expect([title, isPrinted, part.name]).toEqual(['Test', false, 'Flute']);
      expect(midisOf(part.steps)).toEqual([[61], [62], [62], [62], [63], [60]]);
      expect(part.steps[0].notes[0]).toMatchObject({ letter: 'C', alter: 1, diatonic: 28 });
      expect(part.steps[4].notes[0]).toMatchObject({ letter: 'E', alter: -1, beats: 2 });
      expect(part.steps.map(({ measure }) => measure)).toEqual([0, 0, 0, 0, 0, 1]);
      expect(part.steps[5].beat).toBeCloseTo(5);
    }
  });

  test('a clarinet keeps its written notes and its sound', async () => {
    const xml = mscx([chord(60, 14, '<tpc2>16</tpc2>')], '<transposeDiatonic>-1</transposeDiatonic><transposeChromatic>-2</transposeChromatic>');
    const { parts: [part] } = await readScore([new File([xml], 'a.mscx')]);
    expect(part.steps[0].notes[0]).toMatchObject({ midi: 60, letter: 'D', diatonic: 29 });
  });
});

describe('PDF files', () => {
  // A page as pdf.js lists it: five lines, a bar line, and notes from a font that says which symbol each character is.
  const OPS = { constructPath: 1, stroke: 2, beginText: 3, setTextMatrix: 4, showText: 5, setFont: 6, paintImageXObject: 7 };
  const square = [0, 0, 0, 1, 1.2, 0, 1, 1.2, 1, 1, 0, 1, 4];
  const shown = (fontChar, unicode, x, y, size) => [[OPS.setFont, ['f', size]], [OPS.setTextMatrix, [[1, 0, 0, 1, x, y]]], [OPS.showText, [[{ fontChar, unicode, width: 1000 }]]]];
  const line = (x1, y1, x2, y2) => [OPS.constructPath, [OPS.stroke, [[0, x1, y1, 1, x2, y2]]]];
  const page = [...[0, 1, 2, 3, 4].map((i) => line(50, 700 - i * 6, 550, 700 - i * 6)), line(300, 700, 300, 676),
    ...shown('t', 'My song', 200, 760, 24), ...shown('s', '\ue262', 112, 679, 6), ...shown('n', '\ue0a4', 120, 679, 6), ...shown('n', '\ue0a4', 200, 679, 6), ...shown('n', '\ue0a4', 400, 679, 6), ...shown('n', '\ue0a4', 450, 691, 6)];
  const pdfOf = (operators, destroy = vi.fn()) => ({ OPS, getDocument: () => ({ destroy, promise: Promise.resolve({ numPages: 1, getPage: async () => ({
    getOperatorList: async () => ({ fnArray: operators.map(([code]) => code), argsArray: operators.map(([, args]) => args) }),
    view: [0, 0, 600, 800], cleanup() {},
    objs: { has: (id) => id !== 'f_path_t', get: (id) => (id === 'f' ? { fontMatrix: [0.001] } : { path: square }) },
    getViewport: ({ scale }) => ({ width: 600 * scale, height: 800 * scale }), render: () => ({ promise: Promise.resolve() }),
  }) }) }) });

  test('reads pitches from where the notes stand; a sharp lasts until the bar line', async () => {
    const pdfjs = pdfOf(page);
    const { title, parts: [part] } = await readPdf(new Uint8Array(), { pdfjs, references: [] });
    expect(title).toBe('My song');
    expect(midisOf(part.steps)).toEqual([[68], [68], [67], [74]]);
    expect(part.steps.map(({ measure }) => measure)).toEqual([0, 0, 1, 1]);
  });

  const readDrawn = async (...more) => (await readPdf(new Uint8Array(), { pdfjs: pdfOf([...page.slice(0, 6), ...more]), references: [] })).parts;
  const head = (x, y, sign = '\ue0a4') => shown('n', sign, x, y, 6);
  const digit = (text, x, y) => shown(text, text, x, y - 2.2, 6);
  const tabLines = [0, 1, 2, 3, 4, 5].map((i) => line(50, 640 - i * 6, 550, 640 - i * 6));

  test('a small natural over a turn is no new key, and one beside the bar line is', async () => {
    const key = shown('s', '\ue262', 60, 697, 6); // F sharp, at the start of the line
    const [over] = await readDrawn(...key, ...head(120, 697), ...shown('s', '\ue261', 121, 710, 6), ...head(200, 697));
    expect(midisOf(over.steps)).toEqual([[78], [78]]);
    const [beside] = await readDrawn(...key, ...head(120, 697), ...shown('s', '\ue261', 304, 697, 6), ...head(400, 697));
    expect(midisOf(beside.steps)).toEqual([[78], [77]]);
  });

  test('the 8 of a tempo, drawn digit by digit, is no octave sign', async () => {
    const dash = [line(134, 712, 290, 712)];
    const [plain] = await readDrawn(...dash, ...shown('8', '8', 130, 711, 6), ...head(140, 679));
    expect(midisOf(plain.steps)).toEqual([[79]]);
    const [tempo] = await readDrawn(...dash, ...shown('1', '1', 124, 711, 6), ...shown('8', '8', 130, 711, 6), ...shown('0', '0', 136, 711, 6), ...head(140, 679));
    expect(midisOf(tempo.steps)).toEqual([[67]]);
  });

  test('harmonics, with their diamond heads, are notes', async () => {
    const [part] = await readDrawn(...head(120, 679), ...head(200, 679, '\ue0db'));
    expect(midisOf(part.steps)).toEqual([[67], [67]]);
  });

  test('tablature under a staff says where its notes are played', async () => {
    const [part, ...others] = await readDrawn(...tabLines, ...head(120, 679), ...head(200, 691), ...digit('0', 121, 628), ...digit('1', 198, 622), ...digit('2', 204, 622));
    expect(others).toEqual([]);
    expect(part.steps.map(({ notes }) => notes.map(({ midi, place }) => [midi, place]))).toEqual([[[67, { string: 3, fret: 0 }]], [[74, { string: 2, fret: 12 }]]]);
  });

  test('tablature with other music than its staff, or alone, is a part of its own', async () => {
    const frets = [...digit('3', 121, 616), ...digit('2', 200, 622), ...digit('0', 200, 640), ...digit('12', 400, 640)];
    const parts = await readDrawn(...tabLines, line(300, 640, 300, 610), ...head(120, 679), ...head(200, 679), ...frets);
    expect(parts.map(({ steps }) => midisOf(steps))).toEqual([[[67], [67]], [[48], [52, 64], [76]]]);
    const { parts: [alone] } = await readPdf(new Uint8Array(), { pdfjs: pdfOf([...tabLines, ...frets]), references: [] });
    expect(midisOf(alone.steps)).toEqual([[48], [52, 64], [76]]);
    expect(alone.steps[1].notes[0].place).toEqual({ string: 2, fret: 2 });
  });

  test('a staff drawn bar by bar is one staff, whatever the order and length of its pieces', () => {
    const lines = [0, 1, 2, 3, 4].flatMap((i) => [[50, 250], [450, 560], [250, 330], [330, 450]].map(([x1, x2]) => ({ x1, x2, y1: 100 + i * 6, y2: 100 + i * 6, weight: 0.5 })));
    expect(findSystems({ width: 600, lines, shapes: [] }).staves).toMatchObject([{ left: 50, right: 560, top: 100, bottom: 124 }]);
  });

  test('a scanned page goes to the picture reader', async () => {
    const context = { fillRect() {}, drawImage() {}, getImageData: (x, y, w, h) => ({ data: new Uint8ClampedArray(w * h * 4).fill(255) }) };
    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(context);
    const readPages = vi.fn(async () => [{ parts: [readSymbols([{ rhythm: 'note_4', pitch: 'C4', lift: '_', slur: '_', position: 'upper' }], 1)] }]);
    const { parts } = await readPdf(new Uint8Array(), { pdfjs: pdfOf([[OPS.paintImageXObject, ['i']]]), references: [], readPages });
    expect(readPages.mock.calls[0][0][0]).toMatchObject({ width: 1650, height: 2200 });
    expect(midisOf(parts[0].steps)).toEqual([[60]]);
    vi.restoreAllMocks();
  });

  test('the title is the largest text above the music, not a sign such as “mf”', () => {
    const at = (text, y, size, x = 0) => ({ text, y, size, x });
    expect(titleOf({ height: 800, texts: [at('mf', 50, 30), at('Composer', 90, 10), at('Song', 60, 20, 80), at('My', 60, 20), at('Below', 300, 40)] }, 200)).toBe('My Song');
    expect(titleOf({ height: 800, texts: [] })).toBeNull();
    expect(titleOf({ height: 800, texts: [{ ...at('Lang S', 60, 20), right: 90 }, at('yne', 60, 20, 90)] })).toBe('Lang Syne'); // one word in two pieces
  });
});

describe('photos', () => {
  const symbol = (rhythm, pitch = '.', lift = '_', slur = '_', position = 'upper') => ({ rhythm, pitch, lift, slur, position });
  const partsOf = (symbols, staves = 1) => joinSystems([{ parts: [readSymbols(symbols, staves)] }]);

  test('symbols become notes: key, accidentals until the bar line, chords, ties and octave signs', () => {
    const [part] = partsOf([symbol('clef_G2'), symbol('keySignature_1'), symbol('note_4', 'F4'), symbol('note_4', 'F4', 'N'), symbol('note_4', 'F4'), symbol('barline'),
      symbol('note_2', 'F4'), symbol('chord'), symbol('note_2', 'A4'), symbol('note_4', 'C5', '_', 'slurStart'), symbol('barline'), symbol('note_4', 'C5', '_', 'slurStop'),
      symbol('note_8G', 'D5'), symbol('octaveShift_8va'), symbol('note_4', 'E5'), symbol('octaveShiftStop'), symbol('note_4', 'E5', 'b')]);
    expect(midisOf(part.steps)).toEqual([[66], [65], [65], [66, 69], [72], [88], [75]]);
    expect(part.steps.map(({ measure }) => measure)).toEqual([0, 0, 0, 1, 1, 2, 2]);
  });

  test('two staves keep their own hands, and a clef with an 8 below sounds lower', () => {
    const [piano] = partsOf([symbol('clef_G2'), symbol('chord'), symbol('clef_F4', '.', '_', '_', 'lower'), symbol('note_4', 'C5'), symbol('chord'), symbol('note_4', 'C3', '_', '_', 'lower')], 2);
    expect(piano.clefs.map(({ sign }) => sign)).toEqual(['G', 'F']);
    expect(piano.steps[0].notes.map(({ staff, midi }) => [staff, midi])).toEqual([[0, 72], [1, 48]]);
    expect(midisOf(partsOf([symbol('clef_G2_8vb'), symbol('note_4', 'C5')])[0].steps)).toEqual([[60]]);
  });

  test('a system without a resting part keeps the other parts apart', () => {
    const line = (pitch, staves) => readSymbols([symbol('note_4', pitch)], staves);
    const parts = joinSystems([{ parts: [line('C4', 1), line('E4', 2)] }, { parts: [line('G4', 2)] }]);
    expect(parts.map(({ steps }) => midisOf(steps))).toEqual([[[60]], [[64], [67]]]);
  });

  test('lengths, rests and tuplets come from the symbols, and lines read one by one share their beats', () => {
    const upper = [symbol('note_4.', 'E4'), symbol('note_8', 'F4'), symbol('rest_4'), symbol('note_12', 'G4'), symbol('note_12', 'A4'), symbol('note_12', 'B4'), symbol('barline'), symbol('note_1', 'C5'), symbol('barline')];
    const lower = [symbol('note_2', 'C3'), symbol('note_2', 'D3'), symbol('barline'), symbol('rest_1'), symbol('barline')];
    const [first, second] = joinSystems([{ parts: [readSymbols(upper, 1), readSymbols(lower, 1)] }]);
    expect(first.steps.map(({ beat }) => Number(beat.toFixed(3)))).toEqual([0, 1.5, 3, 3.333, 3.667, 4]);
    expect(second.steps.map(({ beat }) => beat)).toEqual([0, 2]);
    expect(first.measures.map(({ beat }) => beat)).toEqual([0, 4]);
  });

  test('finds slanted staves under a shadow, joins two by their bar line and cuts them out straight', () => {
    const [width, height, gap] = [1200, 900, 11];
    const data = new Uint8Array(width * height);
    for (let y = 0; y < height; y += 1) for (let x = 0; x < width; x += 1) data[y * width + x] = 240 - 110 * (x / width);
    const ink = (x, y) => { data[Math.round(y) * width + x] = 25; data[(Math.round(y) + 1) * width + x] = 25; };
    const slope = (x) => x * 0.02;
    for (const top of [150, 270, 600]) for (let i = 0; i < 5; i += 1) for (let x = 80; x < 1120; x += 1) ink(x, top + i * gap + slope(x));
    for (const x of [80, 600, 1117]) for (let y = 150 + slope(x); y < 270 + 4 * gap + slope(x); y += 1) for (const dx of [0, 1, 2]) ink(x + dx, y);
    const systems = cutPage({ width, height, data });
    expect(systems.map((parts) => parts.map(({ staves }) => staves))).toEqual([[2], [1]]);
    const { picture } = systems[1][0];
    expect([picture.width, picture.height]).toEqual([1280, 256]);
    const darkRows = (x) => [...Array(256).keys()].filter((y) => picture.data[y * 1280 + x] < 128);
    const [left, right] = [darkRows(300), darkRows(900)];
    expect(left.length).toBeGreaterThan(4);
    expect(Math.abs(left[0] - right[0])).toBeLessThanOrEqual(2);
    expect(cutPage({ width: 400, height: 300, data: new Uint8Array(120000).fill(250) })).toEqual([]);
  });

  test('takes neither the edge of a table nor tablature for a staff, and finds the notes above wider tablature', () => {
    const [width, height] = [1200, 1000];
    const page = () => new Uint8Array(width * height).fill(240);
    const lines = (data, top, count, gap, from = 80) => { for (let i = 0; i < count; i += 1) for (let x = from; x < 1120; x += 1) for (const dy of [0, 1]) data[(top + i * gap + dy) * width + x] = 25; };
    const tablature = page();
    for (const top of [150, 500]) { lines(tablature, top, 5, 13); lines(tablature, top + 150, 6, 25); }
    const middles = (data) => findStaves({ width, height, data }).map((staff) => Math.round(staff.middle(600)));
    const found = middles(tablature);
    expect(found).toHaveLength(2);
    [176, 526].forEach((middle, i) => expect(Math.abs(found[i] - middle)).toBeLessThanOrEqual(2));
    const table = page();
    lines(table, 300, 5, 12);
    for (let y = 60; y < 130; y += 1) for (let x = 80; x < 1120; x += 1) table[y * width + x] = 90; // wood, with a darker grain
    lines(table, 70, 5, 12);
    expect(middles(table).map((middle) => Math.abs(middle - 324) <= 2)).toEqual([true]);
  });

  test('writes the music down symbol by symbol until the model says it ends', async () => {
    class Tensor { constructor(type, data, dims) { Object.assign(this, { type, data, dims }); } }
    const pick = (size, index) => ({ data: Float32Array.from({ length: size }, (_, i) => (i === index ? 1 : 0)), dims: [1, 1, size] });
    const music = [['clef_G2', '.'], ['note_4', 'C4'], ['EOS', '.']];
    const fed = [];
    const decoder = { run: vi.fn(async (inputs, fetched) => {
      fed.push([Number(inputs.rhythms.data[0]), inputs.context.dims[1], inputs.cache_in0.dims[2], fetched?.length]);
      const [rhythm, pitch] = music[fed.length - 1];
      const out = { out_rhythms: pick(RHYTHMS.length, RHYTHMS.indexOf(rhythm)), out_pitchs: pick(PITCHES.length, PITCHES.indexOf(pitch)), out_lifts: pick(LIFTS.length, 1), out_positions: pick(5, 1), out_articulations: pick(3, 0), out_slurs: pick(SLURS.length, 1) };
      for (let i = 0; i < 32; i += 1) if (!fetched || fetched.includes(`cache_out${i}`)) out[`cache_out${i}`] = new Tensor('float32', new Float32Array(0), [1, 8, i % 4 < 2 ? fed.length : 1280, 64]);
      return out;
    }) };
    const encoder = { run: async () => ({ output: new Tensor('float32', new Float32Array(3 * 512), [1, 3, 512]) }) };
    const symbols = await createStaffReader({ ort: { Tensor }, encoder, decoder })({ data: new Uint8Array(4), width: 2, height: 2 });
    expect(symbols.map(({ rhythm, pitch }) => [rhythm, pitch])).toEqual(music.slice(0, 2));
    expect(fed).toEqual([[1, 3, 0, undefined], [RHYTHMS.indexOf('clef_G2'), 1, 1, 22], [RHYTHMS.indexOf('note_4'), 1, 2, 22]]);
    expect(RHYTHMS[END]).toBe('EOS');
  });

  test('closing the sheet stops the reading; a failed download says so', async () => {
    const worker = () => ({ postMessage: vi.fn(), terminate: vi.fn() });
    const pages = () => [{ width: 1, height: 1, data: new Uint8Array(1) }];
    const [first, second] = [worker(), worker()];
    const control = new AbortController();
    const stopped = readPictures(pages(), { signal: control.signal, createWorker: () => first });
    control.abort();
    await expect(stopped).rejects.toMatchObject({ name: 'AbortError' });
    expect(first.terminate).toHaveBeenCalled();
    const onProgress = vi.fn();
    const failed = readPictures(pages(), { onProgress, createWorker: () => second });
    second.onmessage({ data: { loading: 0.5 } });
    second.onmessage({ data: { error: 'offline' } });
    await expect(failed).rejects.toMatchObject({ key: 'score.error.model' });
    expect(onProgress).toHaveBeenCalledWith({ loading: 0.5 });
  });

  test('refuses a model file that is not the expected one', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => new Response('<html>')));
    await expect(loadModels()).rejects.toThrow('wrong size');
    vi.stubGlobal('fetch', vi.fn(async () => new Response('', { status: 404 })));
    await expect(loadModels()).rejects.toThrow('could not be downloaded');
    expect(MODELS).toHaveLength(2);
  });

  test('the sheet takes a picture the browser cannot open as unreadable', async () => {
    vi.stubGlobal('createImageBitmap', vi.fn().mockRejectedValue(new Error('no decoder')));
    render(<ScoreSheet onOpen={vi.fn()} onClose={vi.fn()} />);
    fireEvent.change(document.querySelector('.score-add input[type=file]'), { target: { files: [new File(['x'], 'IMG_1.HEIC', { type: 'image/heic' })] } });
    await waitFor(() => expect(screen.getAllByRole('status')[0].dataset.tone).toBe('error'));
  });
});

test('an instrument that sounds lower than its printed notes is guessed from its name and can be changed', () => {
  const clefs = [{ sign: 'G', base: 30 }];
  const guess = (name, clef = clefs) => guessSound({ name, clefs: clef }).shift;
  expect(['Guitar', 'Clarinet in B♭', 'Trumpet in C', 'Alto Sax', 'Flute', null].map((name) => guess(name))).toEqual([-12, -2, 0, -9, 0, 0]);
  expect(guess('Guitar', [{ sign: 'G', base: 23 }])).toBe(0);
  const note = { midi: 60, diatonic: 28, letter: 'C', alter: 0, staff: 0, beats: 1 };
  const score = { title: 'x', isPrinted: true, parts: [{ name: 'Alto Sax', clefs, measures: [{ beat: 0, label: '1' }], steps: [{ beat: 0, measure: 0, notes: [note] }] }] };
  const { result } = renderHook(() => useScorePractice());
  act(() => result.current.open(score));
  expect([result.current.sound, result.current.steps[0].notes[0].midi]).toEqual(['eFlat', 51]);
  act(() => result.current.chooseSound('written'));
  expect(result.current.steps[0].notes[0].midi).toBe(60);
  act(() => result.current.open({ ...score, isPrinted: false }));
  expect([result.current.sound, result.current.steps[0].notes[0].midi]).toEqual([null, 60]);
});

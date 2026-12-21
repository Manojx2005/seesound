import { readFileSync } from 'node:fs';
import { Readable } from 'node:stream';
import { describe, expect, test, vi } from 'vitest';
import { CHECKLIST_HTML, PROGRESS_FILE, applyTick, formatProgress, parseProgress, readTasks, validateTick } from '../server/checklist.js';
import { createChecklistMiddleware } from '../server/checklistPlugin.js';

const html = readFileSync(CHECKLIST_HTML, 'utf8');
const tasks = readTasks(html);
const ids = new Set(tasks.map((t) => t.id));

describe('readTasks (from the real checklist page)', () => {
  test('finds all 39 tasks with titles and the right teammate', () => {
    expect(tasks).toHaveLength(39);
    expect(tasks[0]).toEqual({ id: 'd1', title: 'Run the prototype and set up Python', group: 'data' });
    expect(tasks.filter((t) => t.group === 'ux')).toHaveLength(10);
    expect(tasks.filter((t) => t.group === 'data')).toHaveLength(29); // incl. dx1–dx10, added Mon 21 Dec
  });

  test('unescapes apostrophes in titles', () => {
    expect(readTasks("{ id: 'x1', est: '1 h', title: 'Don\\'t panic' }")).toEqual([{ id: 'x1', title: "Don't panic", group: 'data' }]);
  });
});

describe('progress helpers', () => {
  test('parseProgress keeps valid entries and drops junk', () => {
    expect(parseProgress('not json')).toEqual({});
    expect(parseProgress('[1,2]')).toEqual({});
    expect(parseProgress(JSON.stringify({ d1: { done: true, by: 'Turuu', at: '2026-12-07T05:00:00.000Z' }, d2: { done: 'yes' }, d3: null })))
      .toEqual({ d1: { done: true, by: 'Turuu', at: '2026-12-07T05:00:00.000Z' } });
    expect(parseProgress(JSON.stringify({ d1: { done: false, by: 5 } }))).toEqual({ d1: { done: false, by: null, at: null } });
  });

  test('validateTick checks the task, the flag and the name', () => {
    expect(validateTick(null, ids)).toMatch(/JSON/);
    expect(validateTick({ id: 'zz9', done: true, name: 'A' }, ids)).toMatch(/Unknown task/);
    expect(validateTick({ id: 'd1', done: 'yes', name: 'A' }, ids)).toMatch(/true or false/);
    expect(validateTick({ id: 'd1', done: true, name: '  ' }, ids)).toMatch(/name/);
    expect(validateTick({ id: 'd1', done: true, name: '<b>x</b>' }, ids)).toMatch(/plain name/);
    expect(validateTick({ id: 'd1', done: true, name: 'x'.repeat(41) }, ids)).toMatch(/shorter/);
    expect(validateTick({ id: 'd1', done: true, name: 'Turuu' }, ids)).toBeNull();
  });

  test('applyTick returns a new object with name and time', () => {
    const before = Object.freeze({});
    const after = applyTick(before, { id: 'd1', done: true, name: ' Turuu ' }, new Date('2026-12-07T05:00:00Z'));
    expect(after).toEqual({ d1: { done: true, by: 'Turuu', at: '2026-12-07T05:00:00.000Z' } });
  });

  test('formatProgress writes task order, one per line, with a gap between teammates', () => {
    const progress = { u1: { done: true, by: 'B', at: null }, d2: { done: true, by: 'A', at: null }, old9: { done: true, by: 'C', at: null } };
    const text = formatProgress(progress, tasks);
    expect(text).toBe('{\n  "d2": {"done":true,"by":"A","at":null},\n\n  "u1": {"done":true,"by":"B","at":null},\n\n  "old9": {"done":true,"by":"C","at":null}\n}\n');
    expect(JSON.parse(text)).toEqual(progress);
    expect(formatProgress({}, tasks)).toBe('{}\n');
  });
});

describe('checklist route', () => {
  const files = () => {
    const disk = { [PROGRESS_FILE]: '{}\n', [CHECKLIST_HTML]: html };
    const key = (path) => Object.keys(disk).find((k) => path.replaceAll('\\', '/').endsWith(k));
    return {
      disk,
      read: vi.fn(async (path) => { const k = key(path); if (!k) throw new Error('ENOENT'); return disk[k]; }),
      write: vi.fn(async (path, text) => { disk[key(path) ?? PROGRESS_FILE] = text; }),
    };
  };
  const call = async (mw, { method = 'GET', body = '', url = '/api/checklist' } = {}) => {
    const req = Object.assign(Readable.from([Buffer.from(body)]), { url, method });
    const res = { statusCode: 0, setHeader() {}, end(b) { this.body = b; } };
    const next = vi.fn();
    await mw(req, res, next);
    return { status: res.statusCode, json: res.body ? JSON.parse(res.body) : null, next };
  };

  test('saves a tick to the progress file and returns progress', async () => {
    const fs = files();
    const mw = createChecklistMiddleware({ root: '/repo', read: fs.read, write: fs.write, now: () => new Date('2026-12-07T05:00:00Z') });
    const saved = await call(mw, { method: 'POST', body: JSON.stringify({ id: 'd1', done: true, name: 'Turuu' }) });
    expect(saved.status).toBe(200);
    expect(saved.json.progress.d1).toEqual({ done: true, by: 'Turuu', at: '2026-12-07T05:00:00.000Z' });
    expect(JSON.parse(fs.disk[PROGRESS_FILE]).d1.by).toBe('Turuu');
    expect((await call(mw)).json.progress.d1.done).toBe(true);
  });

  test('two quick ticks are both kept', async () => {
    const fs = files();
    const mw = createChecklistMiddleware({ root: '/repo', read: fs.read, write: fs.write });
    await Promise.all([
      call(mw, { method: 'POST', body: JSON.stringify({ id: 'd1', done: true, name: 'A' }) }),
      call(mw, { method: 'POST', body: JSON.stringify({ id: 'u1', done: true, name: 'B' }) }),
    ]);
    expect(Object.keys(JSON.parse(fs.disk[PROGRESS_FILE]))).toEqual(['d1', 'u1']);
  });

  test('rejects bad requests and passes other URLs through', async () => {
    const fs = files();
    const mw = createChecklistMiddleware({ root: '/repo', read: fs.read, write: fs.write });
    expect((await call(mw, { method: 'POST', body: 'nope' })).status).toBe(400);
    expect((await call(mw, { method: 'POST', body: JSON.stringify({ id: 'd1', done: true, name: '' }) })).json.error).toMatch(/name/);
    expect((await call(mw, { method: 'DELETE' })).status).toBe(405);
    expect((await call(mw, { url: '/other' })).next).toHaveBeenCalled();
    expect(fs.write).not.toHaveBeenCalled();
  });

  test('a missing progress file reads as empty; write failures are reported', async () => {
    const read = vi.fn(async (path) => { if (path.includes('progress')) throw new Error('ENOENT'); return html; });
    const mw = createChecklistMiddleware({ root: '/repo', read, write: async () => { throw new Error('disk full'); } });
    expect((await call(mw)).json).toEqual({ progress: {} });
    const failed = await call(mw, { method: 'POST', body: JSON.stringify({ id: 'd1', done: true, name: 'A' }) });
    expect(failed.status).toBe(500);
    expect(failed.json.error).toMatch(/disk full/);
  });
});

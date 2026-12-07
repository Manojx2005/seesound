// Team checklist progress, saved in the repo (docs/checklist-progress.json) so
// teammates can tick tasks in docs/week1-checklist.html, commit, push, and the
// ML lead can confirm the work. The task list itself lives only in the HTML.

export const CHECKLIST_HTML = 'docs/week1-checklist.html';
export const PROGRESS_FILE = 'docs/checklist-progress.json';
const MAX_NAME_LENGTH = 40;

/** Read the tasks ({ id, title, group }) from the checklist HTML. group: 'data' | 'ux'. */
export function readTasks(html) {
  const tasks = [];
  const pattern = /\{\s*id:\s*'([a-z]+\d+)',[^}]*?title:\s*'((?:[^'\\]|\\.)+)'/g;
  for (const [, id, title] of html.matchAll(pattern)) {
    tasks.push({ id, title: title.replace(/\\'/g, "'"), group: id.startsWith('u') ? 'ux' : 'data' });
  }
  return tasks;
}

/** Parse the progress file; anything malformed is dropped rather than trusted. */
export function parseProgress(text) {
  let raw;
  try { raw = JSON.parse(text); } catch { return {}; }
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return {};
  return Object.fromEntries(Object.entries(raw).filter(([, v]) => v && typeof v.done === 'boolean').map(([id, v]) => [id, {
    done: v.done,
    by: typeof v.by === 'string' ? v.by.slice(0, MAX_NAME_LENGTH) : null,
    at: typeof v.at === 'string' ? v.at : null,
  }]));
}

/** Validate a tick from the page: { id, done, name }. Returns an error message or null. */
export function validateTick(body, taskIds) {
  if (!body || typeof body !== 'object') return 'Expected JSON.';
  if (!taskIds.has(body.id)) return 'Unknown task.';
  if (typeof body.done !== 'boolean') return 'done must be true or false.';
  const name = typeof body.name === 'string' ? body.name.trim() : '';
  if (!name) return 'Enter your name first, so the team knows who did it.';
  if (name.length > MAX_NAME_LENGTH || /[\u0000-\u001f<>]/.test(name)) return 'Please use a shorter, plain name.';
  return null;
}

/** Record a tick. Returns a new progress object (the input is not changed). */
export function applyTick(progress, { id, done, name }, now = new Date()) {
  return { ...progress, [id]: { done, by: name.trim(), at: now.toISOString() } };
}

/**
 * Serialise in task order, one task per line, with a blank line between the two
 * teammates' groups, so their commits rarely touch the same lines (fewer merge conflicts).
 */
export function formatProgress(progress, tasks) {
  const line = (id) => `  ${JSON.stringify(id)}: ${JSON.stringify(progress[id])}`;
  const groups = ['data', 'ux'].map((g) => tasks.filter((t) => t.group === g && progress[t.id]).map((t) => line(t.id)));
  const known = new Set(tasks.map((t) => t.id));
  const extra = Object.keys(progress).filter((id) => !known.has(id)).map(line);
  const blocks = [...groups, extra].filter((b) => b.length > 0).map((b) => b.join(',\n'));
  return blocks.length ? `{\n${blocks.join(',\n\n')}\n}\n` : '{}\n';
}

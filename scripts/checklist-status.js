// Prints who has finished which checklist task (from docs/checklist-progress.json).
// Run after pulling: npm run checklist
import { readFileSync } from 'node:fs';
import { CHECKLIST_HTML, PROGRESS_FILE, parseProgress, readTasks } from '../server/checklist.js';

const tasks = readTasks(readFileSync(CHECKLIST_HTML, 'utf8'));
let text = '{}';
try { text = readFileSync(PROGRESS_FILE, 'utf8'); } catch { /* nothing ticked yet */ }
const progress = parseProgress(text);
const out = (line = '') => process.stdout.write(`${line}\n`);
const when = (iso) => (iso ? new Date(iso).toLocaleString([], { weekday: 'short', month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' }) : '');

for (const [group, name] of [['data', 'Data teammate'], ['ux', 'UI/UX teammate']]) {
  const list = tasks.filter((t) => t.group === group);
  const done = list.filter((t) => progress[t.id]?.done).length;
  out(`\n${name}: ${done}/${list.length} done`);
  for (const t of list) {
    const p = progress[t.id];
    const mark = p?.done ? '[x]' : '[ ]';
    const who = p?.done ? `  (${p.by ?? 'someone'}, ${when(p.at)})` : '';
    out(`  ${mark} ${t.id.padEnd(4)} ${t.title}${who}`);
  }
}
out();

// Reads a Chrome trace and says which functions the time went to, on every thread. Used by eval/smoothness.mjs --flame, or
// alone: node eval/flame.mjs trace.json. The trace itself opens as a flame graph in Chrome's Performance panel or ui.perfetto.dev.
import { readFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';

export const FLAME_CATEGORIES = ['devtools.timeline', 'v8.execute', 'blink.user_timing', 'disabled-by-default-devtools.timeline', 'disabled-by-default-v8.cpu_profiler'];
const IDLE = new Set(['(root)', '(idle)', '(program)']);

/** The samples of every thread that ran JavaScript: { name, busyMs, self: Map, total: Map } keyed by "function file:line". */
export function readThreads(events) {
  const names = new Map(events.filter(({ name }) => name === 'thread_name').map(({ pid, tid, args }) => [`${pid}:${tid}`, args.name]));
  const profiles = new Map();
  for (const event of events) {
    if (event.name !== 'Profile' && event.name !== 'ProfileChunk') continue;
    const key = `${event.pid}:${event.id}`;
    if (!profiles.has(key)) profiles.set(key, { pid: event.pid, tid: null, nodes: new Map(), samples: [], deltas: [] });
    const profile = profiles.get(key);
    if (event.name === 'Profile') { profile.tid = event.tid; continue; }
    const { cpuProfile = {}, timeDeltas = [] } = event.args.data;
    (cpuProfile.nodes ?? []).forEach((node) => profile.nodes.set(node.id, node));
    profile.samples.push(...(cpuProfile.samples ?? []));
    profile.deltas.push(...timeDeltas);
  }
  return [...profiles.values()].map(({ pid, tid, nodes, samples, deltas }) => {
    const self = new Map();
    const total = new Map();
    let busyMs = 0;
    const label = ({ callFrame: { functionName, url = '', lineNumber } }) => `${functionName || '(anonymous)'} ${url.split('/').at(-1)}${lineNumber >= 0 ? `:${lineNumber + 1}` : ''}`.trim();
    samples.forEach((id, i) => {
      // A delta is the time since the sample before, so it belongs to that one.
      const ms = Math.max(0, deltas[i + 1] ?? 0) / 1000;
      const leaf = nodes.get(id);
      if (!leaf || IDLE.has(leaf.callFrame.functionName)) return;
      busyMs += ms;
      self.set(label(leaf), (self.get(label(leaf)) ?? 0) + ms);
      const seen = new Set(); // a function that calls itself counts once
      for (let node = leaf; node; node = nodes.get(node.parent)) seen.add(label(node));
      seen.forEach((name) => total.set(name, (total.get(name) ?? 0) + ms));
    });
    return { name: names.get(`${pid}:${tid}`) ?? 'thread', busyMs, self, total };
  }).filter(({ busyMs }) => busyMs > 50).sort((a, b) => b.busyMs - a.busyMs);
}

export function printFlame(events, count = 22) {
  for (const { name, busyMs, self, total } of readThreads(events)) {
    console.log(`\n${name}: ${Math.round(busyMs)} ms of JavaScript`);
    const top = (map) => [...map].filter(([key]) => !key.startsWith('(root)')).toSorted((a, b) => b[1] - a[1]).slice(0, count);
    console.log('  itself:'); top(self).forEach(([key, ms]) => console.log(`  ${ms.toFixed(0).padStart(7)} ms ${(100 * ms / busyMs).toFixed(1).padStart(5)}%  ${key}`));
    console.log('  with what it calls:'); top(total).forEach(([key, ms]) => console.log(`  ${ms.toFixed(0).padStart(7)} ms ${(100 * ms / busyMs).toFixed(1).padStart(5)}%  ${key}`));
  }
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) printFlame(JSON.parse(readFileSync(process.argv[2], 'utf8')).traceEvents);

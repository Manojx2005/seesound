// Runs a module's `runTask(task)` over many tasks in worker threads, results in task order.
// At most half of the logical cores unless told otherwise, so the PC stays usable.
import { cpus } from 'node:os';
import { Worker } from 'node:worker_threads';

export const defaultWorkers = () => Math.max(1, Math.floor(cpus().length / 2));

/** moduleUrl must export runTask(task) => result (both structured-cloneable). A failed task rejects the whole run. */
export function runPool(moduleUrl, tasks, { workers = defaultWorkers(), onResult = () => {} } = {}) {
  if (!tasks.length) return Promise.resolve([]);
  return new Promise((resolve, reject) => {
    const results = new Array(tasks.length);
    const threads = [];
    let next = 0;
    let done = 0;
    const stop = () => threads.forEach((thread) => thread.terminate());
    const fail = (error) => { stop(); reject(error); };
    const give = (thread) => { if (next < tasks.length) { thread.postMessage({ index: next, task: tasks[next] }); next += 1; } };
    for (let i = 0; i < Math.min(workers, tasks.length); i += 1) {
      const thread = new Worker(new URL('./pool-worker.mjs', import.meta.url), { workerData: { poolModule: String(moduleUrl) } });
      threads.push(thread);
      thread.on('error', fail);
      thread.on('message', ({ index, result, error }) => {
        if (error) { fail(new Error(`task ${index}: ${error}`)); return; }
        results[index] = result;
        done += 1;
        onResult(result, done, tasks.length);
        if (done === tasks.length) { stop(); resolve(results); } else give(thread);
      });
      give(thread);
    }
  });
}

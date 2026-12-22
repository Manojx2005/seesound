// One worker thread of pool.mjs. A file of its own: the task module may import pool.mjs, which must not wait for it.
import { parentPort, workerData } from 'node:worker_threads';

const { runTask } = await import(workerData.poolModule);
parentPort.on('message', async ({ index, task }) => {
  try { parentPort.postMessage({ index, result: await runTask(task) }); } catch (error) { parentPort.postMessage({ index, error: error.stack ?? String(error) }); }
});

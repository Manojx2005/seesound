import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { createServer } from 'node:http';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, beforeAll, expect, test } from 'vitest';
import { scoreModelsPlugin } from '../server/scoreModelsPlugin.js';

let folder;
let server;
let url;
beforeAll(async () => {
  folder = await mkdtemp(join(tmpdir(), 'score-models-'));
  await writeFile(join(folder, 'encoder.onnx'), 'model');
  let handler;
  scoreModelsPlugin({ folder }).configureServer({ middlewares: { use: (_, install) => { handler = install; } } });
  server = createServer(handler);
  await new Promise((resolve) => server.listen(0, resolve));
  url = `http://localhost:${server.address().port}`;
});
afterAll(async () => {
  await new Promise((resolve) => server.close(resolve));
  await rm(folder, { recursive: true });
});

test('serves the model files and nothing else', async () => {
  expect(await (await fetch(`${url}/encoder.onnx`)).text()).toBe('model');
  expect((await fetch(`${url}/decoder.onnx`)).status).toBe(404); // not there
  expect((await fetch(`${url}/..%2Fsecret`)).status).toBe(404);
});

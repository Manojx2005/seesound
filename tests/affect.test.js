import { expect, it } from 'vitest';
import { affectEstimate, fittedAffect, prepareAffectHead } from '../src/sound/extractors/affect.js';
import { loadDescriptorVectors, scoreDescriptors } from '../src/sound/extractors/descriptors.js';
import { DESCRIPTOR_PROMPTS, CLAP_DESCRIPTOR_MODEL, CLAP_DIM } from '../src/sound/extractors/descriptorPrompts.js';
import descriptorEmbeddings from '../src/sound/extractors/descriptorEmbeddings.json' with { type: 'json' };
import { createLensEngine } from '../src/sound/lensEngine.js';
import { isLensFrame } from '../src/sound/lensFrame.js';
import { CLEAN, runEmotionEval } from '../src/sound/eval/runEmotion.js';
import { emotionMarkdown, emotionVerification } from '../src/sound/eval/emotionReport.js';
import { tone } from '../src/sound/eval/synthetic.js';

const vec = (i) => Array.from({ length: CLAP_DIM }, (_, index) => Number(index === i));
const mood = (label, score) => ({ mood: { [label]: score } });

it('keeps inferred emotion low-confidence and gates stale model evidence during silence', () => {
  const sad = affectEstimate({ heads: mood('Sad music', .95), level: -24, onsetRate: .2, mode: -.45, tempo: 80 });
  const happy = affectEstimate({ heads: mood('Happy music', .95), level: -18, onsetRate: 6, mode: .45, tempo: 155 });
  expect(sad.valence.raw).toBeLessThan(-.45);
  expect(happy.valence.raw).toBeGreaterThan(.45);
  expect(sad.arousal.raw).toBeLessThan(happy.arousal.raw);
  expect(happy.valence.conf).toBeLessThanOrEqual(.45);
  expect(affectEstimate({ heads: mood('Happy music', .95), level: null, onsetRate: 0 })).toEqual({
    valence: { raw: null, conf: 0 }, arousal: { raw: null, conf: 0 },
  });
});

it('validates a fitted head and applies both affine outputs with clipping', () => {
  const head = { version: 1, model: CLAP_DESCRIPTOR_MODEL, dim: CLAP_DIM,
    valence: { weights: vec(0), bias: .3 }, arousal: { weights: vec(1), bias: -.2 } };
  const valid = prepareAffectHead(head);
  expect(fittedAffect(vec(0), valid)).toMatchObject({ valence: { raw: 1 }, arousal: { raw: -.2 } });
  expect(fittedAffect([NaN], valid)).toBeNull();
  expect(() => prepareAffectHead({ ...head, dim: 12 })).toThrow();
  expect(() => prepareAffectHead({ ...head, valence: { weights: vec(0), bias: Infinity } })).toThrow();
});

it('scores descriptors with cosine similarity and enumerates the research word list', () => {
  expect(DESCRIPTOR_PROMPTS.map(({ id }) => id)).toEqual(['warm', 'bright', 'dark', 'dreamy', 'aggressive', 'smooth', 'metallic', 'airy']);
  const vectors = [{ id: 'warm', vector: vec(0) }, { id: 'bright', vector: vec(1) }];
  const a = scoreDescriptors(vec(0), vectors);
  expect(a['descriptor.warm']).toMatchObject({ raw: 1 });
  expect(a['descriptor.bright']).toMatchObject({ raw: 0 });
  expect(scoreDescriptors(vec(0).map(() => 0), vectors)).toEqual({});
  expect(scoreDescriptors([Infinity], vectors)).toEqual({});
});

it('loads the precomputed CLAP descriptor embeddings with unit norms', () => {
  const vectors = loadDescriptorVectors(descriptorEmbeddings);
  expect(vectors).toHaveLength(DESCRIPTOR_PROMPTS.length);
  for (const item of vectors) {
    const scores = scoreDescriptors(item.vector, vectors);
    expect(scores['descriptor.' + item.id].raw).toBeCloseTo(1, 5);
  }
  expect(() => loadDescriptorVectors({ model: 'other', dim: CLAP_DIM, prompts: [] })).toThrow();
});

it('populates descriptors and affect in lensEngine and gates silence', () => {
  const rate = 48000;
  const head = {
    version: 1, model: CLAP_DESCRIPTOR_MODEL, dim: CLAP_DIM,
    valence: { weights: vec(0), bias: .2 }, arousal: { weights: vec(1), bias: -.1 },
    metrics: { valenceR: .7, arousalR: .8 },
  };
  const vectors = loadDescriptorVectors(descriptorEmbeddings);
  const engine = createLensEngine({ sampleRate: rate, affectHead: head });
  const samples = tone(440, 0.5, rate, 0.25);
  engine.receiveModel({
    heads: mood('Happy music', 0.8),
    embedding: vectors[0].vector,
  });
  let frame;
  for (let i = 0; i < samples.length; i += 2048) {
    const out = engine.push(samples.subarray(i, i + 2048));
    if (out.length) frame = out.at(-1);
  }
  expect(isLensFrame(frame)).toBe(true);
  expect(frame.params['descriptor.warm'].raw).toBeCloseTo(1, 5);
  expect(frame.params['affect.valence'].conf).toBeGreaterThan(.7);

  const silence = new Float32Array(2 * rate);
  for (let i = 0; i < silence.length; i += 2048) {
    const out = engine.push(silence.subarray(i, i + 2048));
    if (out.length) frame = out.at(-1);
  }
  expect(frame.params['affect.valence']).toEqual({ raw: null, value: null, conf: 0 });
  expect(frame.params['affect.arousal']).toEqual({ raw: null, value: null, conf: 0 });
});

it('evaluates synthetic emotion probes and dataset splits cleanly', () => {
  const report = runEmotionEval({ conditions: [CLEAN], date: '2026-12-09' });
  expect(report.results[0].metrics.silenceGating).toBe(1);
  expect(report.results[0].metrics.valenceCheckRate).toBe(1);
  expect(report.results[0].metrics.arousalOrderRate).toBe(1);
  expect(report.headEvaluation.valence.r).toBeGreaterThan(0.95);
  expect(emotionVerification(report)).toEqual({});
  expect(emotionMarkdown(report)).toContain('Heuristic fallback probes');

  const head = {
    version: 1, model: CLAP_DESCRIPTOR_MODEL, dim: CLAP_DIM,
    valence: { weights: vec(0), bias: 0 }, arousal: { weights: vec(1), bias: 0 },
  };
  const dataset = [
    { split: 'train', embedding: vec(0), valence: 0, arousal: 0 },
    { split: 'test', embedding: vec(0), valence: 0.9, arousal: 0.1 },
    { split: 'test', embedding: vec(1), valence: 0.1, arousal: 0.9 },
    { split: 'test', embedding: vec(2), valence: 0, arousal: 0 },
  ];
  const datasetReport = runEmotionEval({ dataset, head, conditions: [CLEAN] });
  expect(datasetReport.usingRealDataset).toBe(true);
  expect(datasetReport.headEvaluation.targetsMet.valence).toBe(true);
  expect(emotionVerification(datasetReport)['affect.valence'].status).toBe('tested');
  expect(emotionMarkdown(datasetReport)).toContain('held-out dataset');
}, 30000);

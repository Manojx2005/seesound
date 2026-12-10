const n = (value) => (Number.isFinite(value) ? value.toFixed(3) : '—');

export function emotionMarkdown(report) {
  const { date, rate, corpus, results, descriptors, headEvaluation, usingRealDataset } = report;
  const lines = [
    '# SeeSound emotion evaluation · ' + date,
    '',
    corpus + ' · ' + rate + ' Hz mono audio.',
    '',
    '## Heuristic fallback probes',
    '',
    '| Condition | Valence checks | Arousal ordering | Silence gating | Estimate µs/hop |',
    '|---|---:|---:|---:|---:|',
    ...results.map(({ label, metrics }) => '| ' + [
      label,
      n(metrics.valenceCheckRate),
      n(metrics.arousalOrderRate),
      n(metrics.silenceGating),
      n(metrics.estimateMicros),
    ].join(' | ') + ' |'),
    '',
    '## CLAP descriptor embeddings',
    '',
    '| Prompts | Dim | Min self-similarity | Max off-diagonal similarity | Scoring µs/result |',
    '|---:|---:|---:|---:|---:|',
    '| ' + [
      descriptors.promptCount,
      descriptors.dim,
      n(descriptors.minSelfSimilarity),
      n(descriptors.maxOffDiagonalSimilarity),
      n(descriptors.microsPerResult),
    ].join(' | ') + ' |',
    '',
    '## Fitted CLAP affect head (' + (usingRealDataset ? 'held-out dataset' : 'synthetic contract check') + ')',
    '',
    '| Clips | Valence r | Valence RMSE | Arousal r | Arousal RMSE | Inference µs/result |',
    '|---:|---:|---:|---:|---:|---:|',
    '| ' + [
      headEvaluation.count,
      n(headEvaluation.valence.r),
      n(headEvaluation.valence.rmse),
      n(headEvaluation.arousal.r),
      n(headEvaluation.arousal.rmse),
      n(headEvaluation.microsPerResult),
    ].join(' | ') + ' |',
    '',
    'The fitted head and the listener evaluation test different estimators. Descriptor prompts require separate listener ratings.',
  ];
  if (report.listenerEvaluation) {
    const { model, corpus: recordings, count, valence, arousal } = report.listenerEvaluation;
    lines.push('', '## Held-out listener ratings', '', model + ' on ' + count + ' ' + recordings + ' recordings.',
      '', '| Axis | Estimates | Pearson r | RMSE | MAE |', '|---|---:|---:|---:|---:|',
      ...[['Valence', valence], ['Arousal', arousal]].map(([axis, stats]) =>
        '| ' + [axis, stats.n, n(stats.r), n(stats.rmse), n(stats.mae)].join(' | ') + ' |'),
      '', 'One-second readings after warm-up were averaged per clip and compared with the clip-level listener mean.');
  }
  return lines.join('\n') + '\n';
}

export function emotionVerification(report) {
  if (!report.usingRealDataset) return {};
  const { valence, arousal, targetsMet } = report.headEvaluation;
  return {
    'affect.valence': { status: targetsMet.valence ? 'tested' : 'unverified', checks: ['Held-out Pearson r ' + n(valence.r)] },
    'affect.arousal': { status: targetsMet.arousal ? 'tested' : 'unverified', checks: ['Held-out Pearson r ' + n(arousal.r)] },
  };
}

const n = (value) => Number.isFinite(value) ? value.toFixed(3) : '—';

export function rhythmMarkdown(report) {
  const lines = [
    '# SeeSound rhythm evaluation · ' + report.date,
    '',
    report.corpus + ' · ' + report.rate + ' Hz mono audio.',
    '',
    '| Condition | Tempo Acc1 | Tempo Acc2 | Beat F1 | Clarity ordering | Syncopation ordering | Beat strength correlation | Tracker µs/chunk | Tempo & grid µs/chunk | Strength µs/chunk |',
    '|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|',
    ...report.results.map(({ label, metrics }) => '| ' + [
      label, metrics.acc1, metrics.acc2, metrics.beatF1, metrics.clarityOrder, metrics.syncopationOrder,
      metrics.strengthCorrelation, metrics.microsPerChunk, metrics.tempoGridMicros, metrics.beatStrengthMicros,
    ].map((value, i) => i ? n(value) : value).join(' | ') + ' |'),
    '',
    'Acc1 uses ±4% tolerance. Acc2 also accepts half, double, third and triple tempo. Beat F1 uses ±70 ms with the first 3.2 seconds excluded for warm-up. The tracker timing includes the existing harmony work. [Tempo accuracy](https://doi.org/10.5334/tismir.43) · [Beat metrics](https://mir-eval.readthedocs.io/latest/api/beat.html)',
    '',
    'See the JSON for per-clip alternatives, false pulses and octave errors. The generated report uses no recordings from Ballroom or GTZAN-Rhythm.',
  ];
  return lines.join('\n') + '\n';
}

const check = (value, meets, metric) => ({ status: meets ? 'tested' : 'unverified', checks: [metric + ' ' + n(value)] });

export function rhythmVerification(report) {
  const clean = report.results.find(({ id }) => id === 'clean').metrics;
  return {
    'rhythm.tempo': check(clean.acc1, clean.acc1 >= .75 && clean.acc2 >= .92, 'Synthetic tempo Acc1'),
    'rhythm.beat': check(clean.beatF1, clean.beatF1 >= .80, 'Synthetic beat F1'),
    'rhythm.pulseClarity': check(clean.clarityOrder, clean.clarityOrder === 1, 'Synthetic clarity ordering'),
    'rhythm.beatStrength': check(clean.strengthCorrelation, clean.strengthCorrelation >= .9, 'Synthetic accent correlation'),
    'rhythm.syncopation': check(clean.syncopationOrder, clean.syncopationOrder === 1, 'Synthetic off-grid ordering'),
  };
}

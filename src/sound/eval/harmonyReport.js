const fields = [
  ['Maj/min WCSR', 'majmin'], ['Sevenths WCSR', 'sevenths'], ['Full vocabulary WCSR', 'vocabulary'],
  ['Inversion agreement', 'inversion'], ['Bass agreement', 'bass'], ['Dyad intervals', 'interval'],
  ['Consonance ordering', 'consonance'], ['Tension ordering', 'tension'], ['Change-rate relative error', 'changeRate'],
];
const n = (x) => Number.isFinite(x) ? x.toFixed(3) : '—';

export function harmonyMarkdown(report) {
  const profile = report.defaultProfile;
  const parts = [
    '# SeeSound harmony evaluation · ' + report.date,
    report.rate + ' Hz mono. The detuned inversion probes supply the authored tuning offset to isolate harmonic inference.',
    '| Condition | ' + fields.map(([label]) => label).join(' | ') + ' | MIREX key | Mode sign |',
    '|---|' + '---:|'.repeat(fields.length + 2),
    ...report.results.map(({ label, metrics }) => '| ' + [label, ...fields.map(([, field]) => n(metrics[field])),
      n(metrics.keyProfiles[profile].key), n(metrics.keyProfiles[profile].mode)].join(' | ') + ' |'),
    '',
    '## Key profiles',
    '| Condition | Krumhansl–Schmuckler | Temperley | Albrecht–Shanahan |',
    '|---|---:|---:|---:|',
    ...report.results.map(({ label, metrics }) => '| ' + [label, ...Object.values(metrics.keyProfiles).map(({ key }) => n(key))].join(' | ') + ' |'),
    '',
    'Live profile: ' + profile + '. Key clarity requires expert ratings. Key scoring uses exact key, dominant, relative and parallel credits. [MIREX key scoring](https://mir-eval.readthedocs.io/latest/api/key.html)',
    '',
    '## Cost',
    '| Operation | µs per 1024-sample capture hop |',
    '|---|---:|',
    ...Object.entries(report.microsecondsPerHop).map(([id, cost]) => '| ' + id + ' | ' + n(cost) + ' |'),
    '',
    'Chord scores are duration-weighted across the authored pitch sets. The 100 ms decision stream includes startup and chord change lag. Bass agreement compares the estimated octave as well as pitch class. Dyad and tension probes use generated partials. The per-clip JSON records chord substitutions, missing bass estimates and key error classes. [Chord evaluation vocabulary](https://mir-eval.readthedocs.io/latest/api/chord.html)',
    '',
    'The corpus contains generated tones and original score progressions. GuitarSet, GiantSteps and expert-rating validation remain pending.',
  ];
  return parts.join('\n') + '\n';
}

const check = (pass, metric, value) => ({ status: pass ? 'tested' : 'unverified', checks: [metric + ' ' + n(value)] });

export function harmonyVerification(report) {
  const { results, defaultProfile } = report;
  const clean = results.find(({ id }) => id === 'clean').metrics;
  const key = clean.keyProfiles[defaultProfile];
  return {
    'harmony.chord': check(clean.majmin >= .80 && clean.sevenths >= .60, 'Synthetic maj/min WCSR', clean.majmin),
    'harmony.key': check(key.key >= .85, 'Synthetic MIREX key', key.key),
    'harmony.mode': check(key.mode >= .9, 'Synthetic mode agreement', key.mode),
    'harmony.intervals': check(clean.interval === 1, 'Synthetic dyad agreement', clean.interval),
    'harmony.consonance': check(clean.consonance === 1, 'Synthetic pairwise ordering', clean.consonance),
    'harmony.tension': check(clean.tension === 1, 'Synthetic cadence ordering', clean.tension),
    'harmony.changeRate': check(clean.changeRate !== null && clean.changeRate <= .10, 'Synthetic relative error', clean.changeRate),
    'pitch.bass': check(clean.bass >= .85, 'Synthetic bass agreement', clean.bass),
  };
}

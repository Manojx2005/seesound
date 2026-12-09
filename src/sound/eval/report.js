import { ROLES } from '../review.js';

const digits = (value) => Number.isFinite(value) ? value.toFixed(3) : '—';
const table = (rows) => rows.map((row) => '| ' + row.join(' | ') + ' |').join('\n');

export function markdownReviews(reviews) {
  const format = (n) => Number.isFinite(n) ? Math.round(n * 100) + '%' : '—';
  const columns = ['Parameter', 'Role', 'Agreement', 'Correct', 'Wrong', 'Not sure', 'Review sessions'];
  const row = (id, role, values) =>
    [id, role, format(values.agreement), values.correct, values.wrong, values.unsure, values.sessions];
  const summary = Object.entries(reviews.parameters).map(([id, counts]) => row(id, 'All roles', counts));
  const breakdown = Object.entries(reviews.roles).flatMap(([role, { parameters }]) =>
    Object.entries(parameters).map(([id, counts]) => row(id, ROLES[role], counts)));
  return [
    '## Expert reviews',
    reviews.sessions + ' imported sessions counted. ' + (reviews.rejected ?? 0) + ' invalid JSON files skipped. Agreement uses Correct and Wrong verdicts. Not sure is shown separately.',
    table([columns, columns.map(() => '---'), ...summary, ...breakdown]),
  ].join('\n\n');
}

export function markdownReport(report) {
  const { rows, conditions, date, costs, rate, hops } = report;
  const header = ['Parameter', 'Synthetic metric', ...conditions.map(({ label }) => label), 'µs/hop', 'Status'];
  const body = rows.map(({ id, metric, results, cpuMicros, status }) => [
    id, metric, ...conditions.map(({ id: condition }) => digits(results[condition])), digits(cpuMicros), status,
  ]);
  const cpu = (costs['lens total'] ?? 0) * rate / 1024 / 1e4;
  const parts = [
    '# SeeSound synthetic evaluation · ' + date,
    rate + ' Hz mono · ' + hops + ' hops · 2048-sample capture blocks.',
    table([header, header.map(() => '---'), ...body]),
    '## CPU',
    table([['Operation', 'µs per hop'], ['---', '---'], ...Object.entries(costs).map(([id, value]) => [id, digits(value)])]),
    'Lens total corresponds to approximately ' + cpu.toFixed(2) + '% of one core on this Node host. It includes frame construction and profiling overhead. The shared tracker is timed separately. Loudness CPU covers both windows and accent. Harmonicity and richness share the periodicity pass. AST inference adds no passes, and the reported label-mapping cost is amortised at one result per second.',
    '## Interpretation',
    'Errors use clean ground truth. Gain changes therefore increase absolute loudness error by design. A dash indicates missing observations or a parameter requiring annotated audio. Relative errors and accuracy are fractions. The machine-readable report contains case observations and failure categories.',
    'Loudness uses generated mono equivalents of the [EBU Tech 3341](https://tech.ebu.ch/docs/tech/tech3341.pdf) case 1 and 2 levels. Unit tests also generate the periodic short-term and momentary checks from cases 9 and 12. Cases 3–7 specify integrated or multichannel checks outside this mono momentary/short-term suite. Pure-tone centroid and synthetic percussion probes are preliminary checks. Fixed external references, corpus and dataset targets, and expert agreement remain pending.',
  ];
  if (report.reviews) parts.push(markdownReviews(report.reviews));
  return parts.join('\n\n') + '\n';
}

export function verificationFor(rows) {
  return Object.fromEntries(rows.filter((row) => row.status === 'tested').map((row) =>
    [row.id, { status: 'tested', checks: [row.metric + ' ' + digits(row.results.clean)] }]));
}

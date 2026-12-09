import { parameterById } from '../sound/registry.js';
import { ROLES, VERDICTS } from '../sound/review.js';

export function parseReview(text) {
  const input = JSON.parse(text);
  if (input?.app !== 'seesound' || input.version !== 1 || !Object.hasOwn(ROLES, input.role)
      || !/^\d{4}-\d{2}-\d{2}$/.test(input.date) || !Array.isArray(input.verdicts)) {
    throw new Error('Expected a SeeSound review file with a valid role and date');
  }
  const verdicts = input.verdicts.map((entry) => {
    if (!entry || !parameterById(entry.param) || typeof entry.clip !== 'string' || !entry.clip.trim()
        || !Number.isFinite(entry.t) || entry.t < 0 || !Object.hasOwn(VERDICTS, entry.verdict)
        || !Object.hasOwn(entry, 'shown') || (entry.correction != null && typeof entry.correction !== 'string')
        || (entry.comment != null && typeof entry.comment !== 'string')) {
      throw new Error('Invalid review verdict');
    }
    const { clip, t, param, shown, verdict, correction = '', comment = '' } = entry;
    return { clip, t, param, shown, verdict, correction: correction ?? '', comment: comment ?? '' };
  });
  return { version: 1, app: 'seesound', role: input.role, date: input.date, verdicts };
}

function reviewKey({ role, date, verdicts }) {
  return JSON.stringify([role, date, verdicts.map((entry) => JSON.stringify(entry)).sort()]);
}

export function addReviews(saved, incoming) {
  return [...new Map([...saved, ...incoming].map((review) => [reviewKey(review), review])).values()];
}

function addCount(map, id, verdict) {
  const row = map.get(id) ?? { correct: 0, wrong: 0, unsure: 0, sessions: 0 };
  map.set(id, row);
  row[verdict] += 1;
}

function countSession(map, parameters) {
  for (const id of parameters) map.get(id).sessions += 1;
}

function describe(row) {
  const judged = row.correct + row.wrong;
  return { ...row, agreement: judged ? row.correct / judged : null };
}

const describeMap = (counts) => Object.fromEntries([...counts].map(([key, value]) => [key, describe(value)]));

export function reviewAgreement(reviews) {
  const parameters = new Map();
  const roles = new Map();
  const totals = new Map([['all', { correct: 0, wrong: 0, unsure: 0, sessions: 0 }]]);
  for (const { role, verdicts } of addReviews([], reviews)) {
    if (!verdicts.length) continue;
    if (!roles.has(role)) roles.set(role, { totals: new Map(), parameters: new Map() });
    const actor = roles.get(role);
    const touched = new Set();
    for (const { param, verdict } of verdicts) {
      addCount(totals, 'all', verdict);
      addCount(parameters, param, verdict);
      addCount(actor.totals, role, verdict);
      addCount(actor.parameters, param, verdict);
      touched.add(param);
    }
    countSession(parameters, touched);
    countSession(actor.parameters, touched);
    countSession(totals, ['all']);
    countSession(actor.totals, [role]);
  }
  return {
    ...describe(totals.get('all')), parameters: describeMap(parameters),
    roles: Object.fromEntries([...roles].map(([role, { totals: totalsByRole, parameters: rows }]) =>
      [role, { ...describe(totalsByRole.get(role)), parameters: describeMap(rows) }])),
  };
}

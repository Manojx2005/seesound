export const ROLES = Object.freeze({
  musician: 'Musician',
  'theory-teacher': 'Music theory teacher',
  'audio-engineer': 'Audio engineer',
  synesthete: 'Synesthete',
  other: 'Other',
});

export const VERDICTS = Object.freeze({ correct: 'Correct', wrong: 'Wrong', unsure: 'Not sure' });

export const sameReviewRow = (a, b) => a.generation === b.generation
  && a.clip === b.clip && a.t === b.t && a.param === b.param;

export function recordVerdict(verdicts, entry) {
  const before = verdicts.find((item) => sameReviewRow(item, entry));
  return [...verdicts.filter((item) => !sameReviewRow(item, entry)), { ...before, ...entry }];
}

export function dateStamp(date = new Date()) {
  return [date.getFullYear(), date.getMonth() + 1, date.getDate()].map((n) => String(n).padStart(2, '0')).join('-');
}

export function createReview(role, entries, date = new Date()) {
  const verdicts = entries.map(({ clip, t, param, shown, verdict, correction = '', comment = '' }) =>
    ({ clip, t, param, shown, verdict, correction, comment }));
  return { version: 1, app: 'seesound', role, date: dateStamp(date), verdicts };
}

// Stage 4: who holds which instrument.
// Purely geometric for now: an instrument belongs to the person it overlaps.
// Pose ("hands on the instrument") can replace associationScore later without
// changing anything else.
import { PERSON, instrumentWeight } from './classes.js';
import { containment, expand } from './geometry.js';

/**
 * A drummer sits behind the kit, so the kit is only partly inside their box,
 * but they are largely inside the kit's box. That second overlap counts a bit less.
 */
export const PERSON_IN_INSTRUMENT_FACTOR = 0.8;

/**
 * How strongly an instrument belongs to a person, 0–1.
 * @param {number[]} personBox
 * @param {number[]} instrumentBox
 * @param {number} personExpand instruments stick out of a person's box (guitar necks), so the box grows by this fraction
 */
export function associationScore(personBox, instrumentBox, personExpand) {
  const instrumentInPerson = containment(instrumentBox, expand(personBox, personExpand));
  const personInInstrument = containment(personBox, instrumentBox) * PERSON_IN_INSTRUMENT_FACTOR;
  return Math.max(instrumentInPerson, personInInstrument);
}

/**
 * Give each person at most one instrument, and each instrument at most one person.
 * Pairs are taken greedily, best first; a pair's rank is
 * association × instrument score × class weight (microphones rank lower).
 * @param {import('./postprocess.js').Detection[]} detections after NMS
 * @param {{ personExpand: number, minAssociation: number }} config
 * @returns {{ performers: object[], unassigned: object[] }} unassigned = instruments nobody holds
 */
export function assignInstruments(detections, { personExpand, minAssociation }) {
  const persons = detections.filter((d) => d.cls === PERSON);
  const instruments = detections.filter((d) => d.cls !== PERSON);

  const pairs = persons.flatMap((person, p) => instruments.map((instrument, i) => {
    const association = associationScore(person.box, instrument.box, personExpand);
    return { p, i, association, rank: association * instrument.score * instrumentWeight(instrument.cls) };
  })).filter((pair) => pair.association >= minAssociation)
    .sort((a, b) => b.rank - a.rank);

  const byPerson = new Map();
  const usedInstruments = new Set();
  for (const pair of pairs) {
    if (byPerson.has(pair.p) || usedInstruments.has(pair.i)) continue;
    byPerson.set(pair.p, pair);
    usedInstruments.add(pair.i);
  }

  const performers = persons.map((person, p) => {
    const pair = byPerson.get(p);
    return {
      person,
      instrument: pair ? instruments[pair.i] : null,
      association: pair ? pair.association : 0,
    };
  });
  const unassigned = instruments.filter((_, i) => !usedInstruments.has(i));
  return { performers, unassigned };
}

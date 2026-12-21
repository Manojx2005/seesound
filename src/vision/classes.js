// What the camera looks for: people, and the instruments they might hold.
// The data lives in classes.json, shared with the Python GPU bench
// (eval/vision_bench), so both sides always use the same classes and names.
//  - Open-vocabulary detectors (OWL-ViT, Grounding DINO…) find each class with
//    text prompts; every prompt maps back to one class.
//  - Fixed-class detectors (D-FINE on Objects365, RF-DETR on COCO…) use their
//    own names, mapped through a "vocabulary" ("Drum" → "Drum kit").
// Names match the instrument labels in SceneFrame (see README "shared data formats").
// The person prompt is only 'a photo of a person': 'a musician on stage' matched
// whole scenes and drum kits (found with the vision lab on real gig photos).
import DATA from './classes.json' with { type: 'json' };

export const PERSON = DATA.person.name;
export const PERSON_CLASS = Object.freeze({ name: PERSON, prompts: Object.freeze([...DATA.person.prompts]) });

/**
 * Instruments, ordered roughly by how often they appear on a band stage.
 * `weight` lowers classes that should lose a tie: a microphone stand often
 * sits in front of a guitarist, and the guitar should win that person.
 * `family` groups instruments that are easy to confuse (bass vs electric guitar).
 */
export const INSTRUMENT_CLASSES = Object.freeze(DATA.instruments.map((c) => Object.freeze({ ...c, prompts: Object.freeze([...c.prompts]) })));

export const INSTRUMENT_NAMES = Object.freeze(INSTRUMENT_CLASSES.map((c) => c.name));
export const ALL_CLASS_NAMES = Object.freeze([PERSON, ...INSTRUMENT_NAMES]);

/** Every prompt, in a fixed order: this is the list an open-vocabulary detector is given. */
export const ALL_PROMPTS = Object.freeze([PERSON_CLASS, ...INSTRUMENT_CLASSES].flatMap((c) => c.prompts));

/** Fixed-class model vocabularies: their label → our class. */
export const VOCABULARIES = Object.freeze(Object.fromEntries(Object.entries(DATA.vocabularies).map(([k, v]) => [k, Object.freeze({ ...v })])));

/** Things the music comes out of that are not instruments (loudspeakers): never assigned to a person. */
export const SOUND_SOURCE_NAMES = Object.freeze((DATA.soundSources ?? []).map((c) => c.name));
const SOURCE_SET = new Set(SOUND_SOURCE_NAMES);
const SOURCE_VOCABULARIES = new Map(Object.keys(DATA.vocabularies).map((vocabulary) => [vocabulary, new Map(
  (DATA.soundSources ?? []).flatMap((c) => (c.vocabularies?.[vocabulary] ?? []).map((label) => [label, c.name])),
)]));
export const isSoundSource = (name) => SOURCE_SET.has(name);

const PROMPT_TO_CLASS = new Map([PERSON_CLASS, ...INSTRUMENT_CLASSES].flatMap((c) => c.prompts.map((p) => [p, c.name])));
const CLASS_NAMES = new Set(ALL_CLASS_NAMES);
const WEIGHTS = new Map(INSTRUMENT_CLASSES.map((c) => [c.name, c.weight]));
const FAMILIES = new Map(INSTRUMENT_CLASSES.map((c) => [c.name, c.family]));

/**
 * The class for a detector label: a prompt, a class name (oracle detections
 * and the GPU bench use class names), or a label from `vocabulary`.
 * Unknown labels give null.
 * @param {string} label
 * @param {string} [vocabulary] a key of VOCABULARIES, for fixed-class models
 */
export function classOf(label, vocabulary) {
  if (vocabulary) return VOCABULARIES[vocabulary]?.[label] ?? SOURCE_VOCABULARIES.get(vocabulary)?.get(label) ?? null;
  if (PROMPT_TO_CLASS.has(label)) return PROMPT_TO_CLASS.get(label);
  return CLASS_NAMES.has(label) || SOURCE_SET.has(label) ? label : null;
}

export const isInstrument = (name) => WEIGHTS.has(name);
export const instrumentWeight = (name) => WEIGHTS.get(name) ?? 1;
/** The instrument family ('guitars', 'drums'…), or the name itself for anything else ('none'). */
export const familyOf = (name) => FAMILIES.get(name) ?? name;

/** Stage columns, as the camera sees them (not stage-left/stage-right). */
export const POSITIONS = Object.freeze(['left', 'center', 'right']);

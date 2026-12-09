import { pickScores } from '../../genre/scoring.js';
import { RELEVANT_LABELS } from '../../genre/taxonomy.js';

const moods = ['Happy', 'Sad', 'Tender', 'Exciting', 'Angry', 'Scary', 'Funny'];
const voices = {
  singing: ['Singing'], male: ['Male singing'], female: ['Female singing'], child: ['Child singing'],
  choir: ['Choir'], rap: ['Rapping'], speech: ['Speech'], humming: ['Humming'],
};
const instruments = [
  'Musical instrument', 'Plucked string instrument', 'Guitar', 'Electric guitar', 'Bass guitar', 'Acoustic guitar',
  'Steel guitar, slide guitar', 'Banjo', 'Sitar', 'Mandolin', 'Zither', 'Ukulele', 'Keyboard (musical)', 'Piano',
  'Electric piano', 'Organ', 'Electronic organ', 'Hammond organ', 'Synthesizer', 'Sampler', 'Harpsichord',
  'Percussion', 'Drum kit', 'Drum machine', 'Drum', 'Snare drum', 'Bass drum', 'Timpani', 'Tabla', 'Cymbal',
  'Hi-hat', 'Wood block', 'Tambourine', 'Rattle (instrument)', 'Maraca', 'Gong', 'Tubular bells', 'Mallet percussion',
  'Marimba, xylophone', 'Glockenspiel', 'Vibraphone', 'Steelpan', 'Orchestra', 'Brass instrument', 'French horn',
  'Trumpet', 'Trombone', 'Bowed string instrument', 'String section', 'Violin, fiddle', 'Cello', 'Double bass',
  'Wind instrument, woodwind instrument', 'Flute', 'Saxophone', 'Clarinet', 'Harp', 'Bell', 'Church bell',
  'Jingle bell', 'Tuning fork', 'Chime', 'Wind chime', 'Harmonica', 'Accordion', 'Bagpipes', 'Didgeridoo',
  'Shofar', 'Theremin', 'Singing bowl',
];
const idOf = (label) => label.toLowerCase().replace(/[,()]/g, '').replace(/[ -]+(.)/g, (_, next) => next.toUpperCase());
const head = (group, id, labels, label = labels[0]) => Object.freeze({
  id: group + '.' + id, group, labels: Object.freeze(labels), label,
});

export const AST_HEADS = Object.freeze([
  ...moods.map((mood) => head('mood', mood.toLowerCase(), [mood + ' music'])),
  ...instruments.map((label) => head('instrument', idOf(label), [label])),
  ...Object.entries(voices).map(([id, labels]) => head('voice', id, labels)),
]);

const groups = ['mood', 'instrument', 'voice'];
const groupLabels = Object.fromEntries(groups.map((group) =>
  [group, new Set(AST_HEADS.filter((h) => h.group === group).flatMap((h) => h.labels))]));
const wanted = [...new Set([...RELEVANT_LABELS, ...AST_HEADS.flatMap(({ labels }) => labels)])];

function groupScores(scores) {
  const entries = Object.entries(scores).filter(([, value]) => Number.isFinite(value));
  return Object.fromEntries(groups.map((group) =>
    [group, Object.fromEntries(entries.filter(([label]) => groupLabels[group].has(label)))]));
}

export function pickAstHeads(logits, labels) {
  return groupScores(pickScores(logits, labels, wanted));
}

export function pickAstScores(logits, labels) {
  // Preserve label iteration order and the same sigmoid and genre whitelist.
  const scores = pickScores(logits, labels, wanted);
  return {
    scores: Object.fromEntries(Object.entries(scores).filter(([label]) => RELEVANT_LABELS.includes(label))),
    heads: groupScores(scores),
  };
}

export function semanticValues(heads) {
  if (!heads) return {};
  return Object.fromEntries(AST_HEADS.flatMap(({ id, group, labels }) => {
    const scores = labels.map((label) => heads[group]?.[label]).filter(Number.isFinite);
    if (!scores.length) return [];
    const raw = Math.max(...scores);
    return [[id, { raw, conf: raw }]];
  }));
}

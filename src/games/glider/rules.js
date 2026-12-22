// The rules of Voice glider. Pure: a state, the time passed and where the voice points give the next state.
// Lengths are in screen heights: y runs from 0 (bottom) to 1 (top), x from the left edge.

export const GLIDER_SIZE = 0.02; // radius
export const GATE_WIDTH = 0.075;
const FIRST_GATE_S = 2.6;
const FOLLOW = 7; // how quickly the glider goes where the voice points, per second
const HOLD_S = 0.5; // time to breathe before it starts to sink
const SINK = 0.14; // heights per second
const [LOWEST, HIGHEST] = [0.1, 0.9];
const HARDEST_AT = 24; // gates until it is as fast and narrow as it gets
const MAX_STEP_S = 0.05;

const NOTES = [0, 1, 2, 3, 4, 5, 6, 8, 9, 10, 11]; // G's ice blue would vanish in the sky

const between = (from, to, t) => from + (to - from) * t;
const clamp = (value, low, high) => Math.max(low, Math.min(high, value));

/** How the game is after `score` gates: speed (heights/s), half the opening, distance and the largest jump between gates. */
export function levelAt(score) {
  const t = Math.min(1, score / HARDEST_AT);
  return { speed: between(0.2, 0.33, t), half: between(0.17, 0.115, t), distance: between(0.56, 0.62, t), jump: between(0.26, 0.42, t) };
}

export function newGame(x) {
  return { x, y: 0.5, target: 0.5, silentS: 0, score: 0, travelled: 0, gates: [], made: 0, isOver: false };
}

function nextGate(game, x, random) {
  const { half, jump } = levelAt(game.made);
  const before = game.gates.at(-1)?.gap ?? 0.5;
  const gap = clamp(before + (random() * 2 - 1) * jump, 0.24, 0.76);
  return { id: game.made, x, gap: game.made === 0 ? 0.5 : gap, half, note: NOTES[Math.floor(random() * NOTES.length)], isPassed: false };
}

/** Always enough gates to fill a screen `aspect` heights wide. */
function addGates(game, aspect, random) {
  let next = game;
  for (;;) {
    const { speed, distance } = levelAt(next.made);
    const last = next.gates.at(-1);
    const x = last ? last.x + distance : Math.max(next.x + speed * FIRST_GATE_S, 0.45);
    if (last && x > aspect + distance) return next;
    next = { ...next, gates: [...next.gates, nextGate(next, x, random)], made: next.made + 1 };
  }
}

export const isHit = (game, gate) => Math.abs(gate.x - game.x) < GATE_WIDTH / 2 + GLIDER_SIZE * 0.8
  && Math.abs(game.y - gate.gap) > gate.half - GLIDER_SIZE * 0.8;

/**
 * @param height where the voice points, 0 to 1, or null while there is no voice
 * @param aspect the screen's width divided by its height
 */
export function stepGame(game, { seconds, height, aspect, random = Math.random }) {
  if (game.isOver) return game;
  const dt = Math.min(MAX_STEP_S, seconds);
  const silentS = height === null ? game.silentS + dt : 0;
  const sunk = silentS > HOLD_S ? game.target - SINK * dt : game.target;
  const target = clamp(height === null ? sunk : between(LOWEST, HIGHEST, height), LOWEST, HIGHEST);
  const y = game.y + (target - game.y) * (1 - Math.exp(-dt * FOLLOW));
  const move = levelAt(game.score).speed * dt;
  const gates = game.gates
    .map((gate) => ({ ...gate, x: gate.x - move, isPassed: gate.isPassed || gate.x - move < game.x - GATE_WIDTH / 2 - GLIDER_SIZE }))
    .filter((gate) => gate.x > -GATE_WIDTH);
  const passed = gates.filter((gate) => gate.isPassed && !game.gates.find(({ id }) => id === gate.id).isPassed).length;
  const moved = addGates({ ...game, y, target, silentS, gates, travelled: game.travelled + move, score: game.score + passed }, aspect, random);
  return { ...moved, isOver: moved.gates.some((gate) => isHit(moved, gate)) };
}

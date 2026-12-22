// The small trained model (scripts/instrument-model) that turns the outputs of the two sound models the app already
// runs into "how likely is each instrument family playing": one weighted sum per family over AST's 527 AudioSet
// logits, plus one over CLAP's 512 values when that model is loaded.
import { decodePacked } from './packedLayer.js';

const sigmoid = (value) => 1 / (1 + Math.exp(-value));

/** layer * input for one row. */
function rowSum({ cols, weights }, row, input) {
  let sum = 0;
  for (let c = 0; c < cols; c += 1) sum += weights[row * cols + c] * input[c];
  return sum;
}

/**
 * doc: instrumentModel.json. Returns (logits, embedding | null) => { family: probability }, or null when the
 * inputs do not fit the model (another AudioSet model, for example).
 */
export function createInstrumentModel(doc) {
  const alone = decodePacked(doc.ast);
  const [withAst, withClap] = [decodePacked(doc.both.ast), decodePacked(doc.both.clap)];
  return (logits, embedding = null) => {
    if (logits?.length !== alone.cols || (embedding && embedding.length !== withClap.cols)) return null;
    return Object.fromEntries(doc.families.map((id, row) => [id, sigmoid(embedding
      ? withAst.bias[row] + rowSum(withAst, row, logits) + rowSum(withClap, row, embedding)
      : alone.bias[row] + rowSum(alone, row, logits))]));
  };
}

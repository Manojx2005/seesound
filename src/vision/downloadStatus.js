// Turns transformers.js download progress into a useful error message, so
// "Failed to fetch" says which file broke and how far it got.

/**
 * @param {Map<string, { loaded?: number, total?: number, status?: string }>} files progress events by file name
 * @param {string} message the original error message
 */
export function describeLoadFailure(files, message) {
  const unfinished = [...files.entries()].filter(([, f]) => f.status !== 'done' && !(f.total > 0 && f.loaded >= f.total));
  if (unfinished.length === 0) return message;
  const parts = unfinished.map(([name, f]) => (f.total > 0 ? `${name} (${Math.round((100 * (f.loaded ?? 0)) / f.total)}% of ${Math.round(f.total / 1e6)} MB)` : name));
  return `${message}, while downloading ${parts.join(', ')}. Check the connection and press Load model again (finished files stay cached).`;
}

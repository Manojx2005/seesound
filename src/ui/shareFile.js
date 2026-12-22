// Sharing and saving a file made in the page.

/** True when this device can share this kind of file to other apps. */
export function canShareFile(file, nav = globalThis.navigator) {
  return typeof nav?.share === 'function' && Boolean(nav.canShare?.({ files: [file] }));
}

/** Opens the share menu. Resolves 'shared', 'cancelled' (the person closed it) or 'failed'. */
export async function shareFile(file, nav = globalThis.navigator) {
  try {
    await nav.share({ files: [file] });
    return 'shared';
  } catch (error) {
    return error?.name === 'AbortError' ? 'cancelled' : 'failed';
  }
}

export function saveFile(file) {
  const href = URL.createObjectURL(file);
  Object.assign(document.createElement('a'), { href, download: file.name }).click();
  setTimeout(() => URL.revokeObjectURL(href), 10_000); // after the browser has read it
}

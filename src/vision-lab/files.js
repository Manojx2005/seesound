// Browser file helpers for the lab: pick images, read JSON, save downloads.

const IMAGE_TYPES = /^image\/(jpeg|png|webp|gif|bmp|avif)$/;

/** Picked files → pictures with a display URL and pixel size. Skips non-images, reporting them. */
export async function loadPictures(fileList) {
  const pictures = [];
  const skipped = [];
  for (const file of fileList) {
    const path = file.webkitRelativePath || file.name;
    if (!IMAGE_TYPES.test(file.type)) { skipped.push(path); continue; }
    try {
      const bitmap = await createImageBitmap(file);
      pictures.push({ path, blob: file, url: URL.createObjectURL(file), width: bitmap.width, height: bitmap.height });
      bitmap.close();
    } catch {
      skipped.push(path);
    }
  }
  return { pictures, skipped };
}

export async function readJsonFile(file) {
  const text = await file.text();
  try {
    return JSON.parse(text);
  } catch (error) {
    throw new Error(`${file.name} is not valid JSON: ${error.message}`);
  }
}

export function download(name, text, type = 'application/json') {
  const url = URL.createObjectURL(new Blob([text], { type }));
  const a = Object.assign(document.createElement('a'), { href: url, download: name });
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

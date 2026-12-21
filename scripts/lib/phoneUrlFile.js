// Where `npm run dev:phone` leaves the address a phone can open (Cloudflare tunnel or local-network HTTPS), so the
// dev server can hand it to the page for the AR camera's QR code. Lives under node_modules/.cache: never committed.
import { mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';

export const PHONE_URL_FILE = join('node_modules', '.cache', 'seesound', 'phone-url.json');
const KINDS = new Set(['tunnel', 'lan']);

/** Only https addresses with a host: a phone's camera and microphone need a secure page. */
export function isPhoneUrl(value) {
  try {
    const url = new URL(value);
    return url.protocol === 'https:' && Boolean(url.hostname);
  } catch {
    return false;
  }
}

/** The record for an app address: { kind, app, ar }. Throws on anything a phone couldn't use. */
export function phoneRecord(kind, appUrl) {
  if (!KINDS.has(kind)) throw new Error(`unknown phone address kind "${kind}"`);
  const app = appUrl.endsWith('/') ? appUrl : `${appUrl}/`;
  if (!isPhoneUrl(app)) throw new Error(`a phone needs an https address, got "${appUrl}"`);
  return { kind, app, ar: `${app}ar.html` };
}

export function writePhoneUrl(record, root = process.cwd(), fs = { mkdirSync, writeFileSync }) {
  const file = join(root, PHONE_URL_FILE);
  fs.mkdirSync(dirname(file), { recursive: true });
  fs.writeFileSync(file, JSON.stringify(record), 'utf8');
}

/** The saved record, or null when phone mode isn't running (or the file is unreadable or not a valid record). */
export function readPhoneUrl(root = process.cwd(), read = readFileSync) {
  try {
    const record = JSON.parse(read(join(root, PHONE_URL_FILE), 'utf8'));
    return KINDS.has(record?.kind) && isPhoneUrl(record.app) && isPhoneUrl(record.ar) ? record : null;
  } catch {
    return null;
  }
}

export function clearPhoneUrl(root = process.cwd(), remove = rmSync) {
  remove(join(root, PHONE_URL_FILE), { force: true });
}

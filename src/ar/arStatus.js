// Status line text and tone for the AR view (no ML model download state). Pure.
import { statusLine } from '../ui/copy.js';
import { t } from '../ui/i18n/index.js';

const READY_MODEL = Object.freeze({ status: 'ready' });
const LIVE = new Set(['listening', 'silent']);

/** Status text and tone for the AR top bar. */
export function arStatusLine(session) {
  if (session.status === 'paused') return { text: t('ar.paused'), tone: 'idle' };
  if (session.source === 'demo' && LIVE.has(session.status)) return { text: t('ar.demoStatus'), tone: 'live' };
  return statusLine(READY_MODEL, session);
}

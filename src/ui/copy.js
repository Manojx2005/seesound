// Pure helpers that turn app state into what the screen says and shows.
import { DEFAULT_LOUDNESS } from '../audio/loudness.js';
import { displayName } from '../genre/taxonomy.js';
import { t } from './i18n/index.js';
import { genreName } from './i18n/terms.js';

const toMb = (bytes) => (bytes / 1e6).toFixed(0);
const MIN_BYTES_TO_SHOW = 1e6; // small config files arrive first; don't show "0 of 0 MB"
const ACTIVE = new Set(['listening', 'silent']);

function downloadText(model) {
  return model.total >= MIN_BYTES_TO_SHOW ? t('status.mb', { loaded: toMb(model.loaded), total: toMb(model.total) }) : null;
}

/** The small status line above the headline. tone: 'idle' | 'live' | 'error' */
export function statusLine(model, session) {
  if (model.status === 'error') return { text: model.error, tone: 'error' };
  if (model.status === 'loading') {
    const progress = downloadText(model);
    if (ACTIVE.has(session.status)) {
      return { text: t('status.listeningDownload', { progress }), tone: 'live' };
    }
    const text = progress ? t('status.downloading', { progress }) : t('status.loading');
    return { text, tone: 'idle' };
  }
  switch (session.status) {
    case 'starting': return { text: t('status.starting'), tone: 'idle' };
    case 'listening': return { text: t('status.listening'), tone: 'live' };
    case 'silent': return { text: t('status.silent'), tone: 'live' };
    case 'ended': return { text: t('status.ended'), tone: 'idle' };
    case 'stopped': return { text: t('status.stopped'), tone: 'idle' };
    case 'error': return { text: session.error, tone: 'error' };
    default: return { text: t('status.ready'), tone: 'idle' };
  }
}

/** The big headline and the line under it. japan (optional) adds "Japanese · <style>" when likely. */
export function headline(summary, session, japan = null) {
  if (!summary) {
    if (session.status === 'listening' || session.status === 'silent') {
      const what = session.source === 'microphone' ? t('head.liveSound') : t('quote', { text: session.source });
      return { title: t('head.listening'), subtitle: t('head.collecting', { what }), color: null };
    }
    return { title: t('head.waiting'), subtitle: t('head.waitingSub'), color: null };
  }
  if (summary.state === 'no-music') {
    return { title: t('head.noMusic'), subtitle: t('head.noMusicSub'), color: null };
  }
  if (summary.state === 'unclear') {
    return { title: t('head.unclear'), subtitle: t('head.unclearSub'), color: null };
  }
  const names = summary.genres.slice(0, 3).map((g) => displayName(g.label));
  const parts = japan?.isJapanese && japan.top ? [t('head.japanese', { style: japan.top.label }), ...names.slice(0, 2)] : names;
  return { title: genreName(summary.topFamily.name), subtitle: parts.join(' · '), color: summary.topFamily.color };
}

const METER_FLOOR_DB = -80;

/**
 * Input meter: bar fraction on a -80..0 dBFS scale, a dB readout, and a hint
 * about boosting. level = RMS (0–1); gainDb = boost applied by the last analysis;
 * isBoosted = steady on/off flag (with hysteresis) so the hint doesn't flicker.
 */
export function levelReadout(level, gainDb = 0, isBoosted = false, maxGainDb = DEFAULT_LOUDNESS.maxGainDb) {
  const db = level > 0 ? 20 * Math.log10(level) : -Infinity;
  const fraction = Number.isFinite(db) ? Math.min(1, Math.max(0, (db - METER_FLOOR_DB) / -METER_FLOOR_DB)) : 0;
  const text = Number.isFinite(db) && db > METER_FLOOR_DB ? `${Math.round(db)} dB` : '–';
  let hint = null;
  if (gainDb >= maxGainDb) hint = t('level.veryQuiet');
  else if (isBoosted) hint = t('level.boosted', { db: Math.round(gainDb) });
  return { fraction, text, hint };
}

/**
 * How strongly each family's colour glows (0–1). The leader dominates and
 * weak or absolute-low scores fade out, so the room isn't muddy.
 */
export function auraStrengths(families) {
  const strongest = Math.max(1e-6, ...families.map((f) => f.score));
  return Object.fromEntries(families.map(({ id, score }) => {
    const share = score / strongest;
    return [id, Math.min(1, share ** 2 * Math.min(1, score * 3))];
  }));
}

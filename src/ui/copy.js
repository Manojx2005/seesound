// Pure helpers that turn app state into what the screen says and shows.
import { DEFAULT_LOUDNESS } from '../audio/loudness.js';
import { displayName } from '../genre/taxonomy.js';

const toMb = (bytes) => (bytes / 1e6).toFixed(0);
const MIN_BYTES_TO_SHOW = 1e6; // small config files arrive first; don't show "0 of 0 MB"
const ACTIVE = new Set(['listening', 'silent']);

function downloadText(model) {
  return model.total >= MIN_BYTES_TO_SHOW ? `${toMb(model.loaded)} of ${toMb(model.total)} MB` : null;
}

/** The small status line above the headline. tone: 'idle' | 'live' | 'error' */
export function statusLine(model, session) {
  if (model.status === 'error') return { text: model.error, tone: 'error' };
  if (model.status === 'loading') {
    const progress = downloadText(model);
    if (ACTIVE.has(session.status)) {
      return { text: `Listening. Analysis starts once the model has downloaded${progress ? ` (${progress})` : ''}.`, tone: 'live' };
    }
    const text = progress
      ? `Downloading the listening model… ${progress} (only the first time). You can start listening now.`
      : 'Loading the listening model… You can start listening now.';
    return { text, tone: 'idle' };
  }
  switch (session.status) {
    case 'starting': return { text: 'Starting audio…', tone: 'idle' };
    case 'listening': return { text: 'Listening', tone: 'live' };
    case 'silent': return { text: 'Listening… it’s silent right now', tone: 'live' };
    case 'ended': return { text: 'The file finished playing', tone: 'idle' };
    case 'stopped': return { text: 'Stopped', tone: 'idle' };
    case 'error': return { text: session.error, tone: 'error' };
    default: return { text: 'Ready', tone: 'idle' };
  }
}

/** The big headline and the line under it. japan (optional) adds "Japanese · <style>" when likely. */
export function headline(summary, session, japan = null) {
  if (!summary) {
    if (session.status === 'listening' || session.status === 'silent') {
      const what = session.source === 'microphone' ? 'live sound' : `“${session.source}”`;
      return { title: 'Listening…', subtitle: `Collecting a few seconds of ${what}.`, color: null };
    }
    return { title: 'Waiting for sound', subtitle: 'Pick a microphone or an audio file to begin.', color: null };
  }
  if (summary.state === 'no-music') {
    return { title: 'No music yet', subtitle: 'I can hear sound, but it doesn’t sound like music.', color: null };
  }
  if (summary.state === 'unclear') {
    return { title: 'Hard to tell', subtitle: 'It’s music, but no genre stands out yet.', color: null };
  }
  const names = summary.genres.slice(0, 3).map((g) => displayName(g.label));
  const parts = japan?.isJapanese && japan.top ? [`Japanese · ${japan.top.label}`, ...names.slice(0, 2)] : names;
  return { title: summary.topFamily.name, subtitle: parts.join(' · '), color: summary.topFamily.color };
}

const METER_FLOOR_DB = -80;
const QUIET_DB = -45;

/**
 * Input meter: bar fraction on a -80..0 dBFS scale, a dB readout, and a hint
 * when the input is quiet. level = RMS (0–1); gainDb = boost applied last analysis.
 */
export function levelReadout(level, gainDb = 0, maxGainDb = DEFAULT_LOUDNESS.maxGainDb) {
  const db = level > 0 ? 20 * Math.log10(level) : -Infinity;
  const fraction = Number.isFinite(db) ? Math.min(1, Math.max(0, (db - METER_FLOOR_DB) / -METER_FLOOR_DB)) : 0;
  const text = Number.isFinite(db) && db > METER_FLOOR_DB ? `${Math.round(db)} dB` : '–';
  let hint = null;
  if (gainDb >= maxGainDb) hint = 'Very quiet: move the mic closer or turn up its gain.';
  else if (gainDb > 6) hint = `Quiet input, boosted +${Math.round(gainDb)} dB for analysis.`;
  else if (Number.isFinite(db) && db < QUIET_DB && db > METER_FLOOR_DB) hint = 'Quiet input: it will be boosted for analysis.';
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

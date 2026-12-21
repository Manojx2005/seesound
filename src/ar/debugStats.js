// Formats diagnostic telemetry rows for the ?debug AR overlay. Pure.
import { shortName } from '../harmony/theory.js';
import { t } from '../ui/i18n/index.js';

const DASH = '—';

const fmtMs = (value, dp = 0) => (Number.isFinite(value) ? `${value.toFixed(dp)} ms` : DASH);
const fmtDb = (value) => (Number.isFinite(value) ? `${value.toFixed(1)} dBFS` : DASH);

function formatChord(chord) {
  if (!chord) return DASH;
  const pct = Number.isFinite(chord.score) ? `${Math.round(chord.score * 100)}%` : DASH;
  const suffix = chord.isClear ? '' : ' ?';
  return `${shortName(chord)} (${pct})${suffix}`;
}

const SOURCE_KEYS = Object.freeze({ microphone: 'ar.source.microphone', demo: 'ar.source.demo', song: 'ar.source.song', computer: 'ar.source.computer' });
const formatSource = (source) => (SOURCE_KEYS[source] ? t(SOURCE_KEYS[source]) : DASH);

function formatWakeLock(wakeLock) {
  if (!wakeLock?.supported) return DASH;
  if (wakeLock.held) return t('ar.debug.yes');
  return wakeLock.error ? `${t('ar.debug.no')} (${wakeLock.error})` : t('ar.debug.no');
}

/** "Music · clear 0.92 / hold 0.61": the music detector's verdict and the shares it is based on. */
function formatMusic(stats) {
  if (stats.isMusic === undefined) return DASH;
  const shares = stats.musicShares ? ` · ${stats.musicShares.clear.toFixed(2)} / ${stats.musicShares.hold.toFixed(2)}` : '';
  return `${t(stats.isMusic ? 'ar.debug.music.yes' : 'ar.debug.music.no')}${shares}`;
}

function formatPlayers(players) {
  if (!players || players.status === 'off') return DASH;
  const status = t(`ar.debug.players.${players.status}`);
  return players.status === 'ready' ? `${players.boxes.length} · ${status}` : status;
}

/** Builds ordered diagnostic rows for DebugOverlay. */
export function debugRows({ fps = null, stats = {}, harmony = {}, lightMs = null, wakeLock = null, isolated = false, melody, players } = {}) {
  const rows = [
    { id: 'fps', labelKey: 'ar.debug.fps', value: Number.isFinite(fps) ? `${fps} fps` : DASH },
    { id: 'level', labelKey: 'ar.debug.level', value: fmtDb(stats.levelDb) },
    { id: 'chord', labelKey: 'ar.debug.chord', value: formatChord(harmony.chord) },
    { id: 'bpm', labelKey: 'ar.debug.bpm', value: Number.isFinite(harmony.bpm) ? `${Math.round(harmony.bpm)}` : DASH },
    { id: 'beats', labelKey: 'ar.debug.beats', value: Number.isFinite(harmony.count) ? `${harmony.count}` : '0' },
    { id: 'latency', labelKey: 'ar.debug.latency', value: fmtMs(lightMs, 0) },
    { id: 'lead', labelKey: 'ar.debug.lead', value: fmtMs(stats.leadMs, 0) },
    { id: 'cpu', labelKey: 'ar.debug.cpu', value: stats.chunks > 0 ? fmtMs(stats.processMs, 2) : DASH },
    { id: 'source', labelKey: 'ar.debug.source', value: formatSource(stats.source) },
    { id: 'music', labelKey: 'ar.debug.music', value: formatMusic(stats) },
    { id: 'isolated', labelKey: 'ar.debug.isolated', value: isolated ? t('ar.debug.yes') : t('ar.debug.no') },
    { id: 'wakeLock', labelKey: 'ar.debug.wakeLock', value: formatWakeLock(wakeLock) },
  ];
  if (players !== undefined) rows.push({ id: 'players', labelKey: 'ar.debug.players', value: formatPlayers(players) });
  if (melody !== undefined) {
    rows.splice(3, 0, { id: 'melody', labelKey: 'ar.debug.melody', value: melody?.name ?? DASH });
  }
  return rows;
}

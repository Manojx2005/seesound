import { useEffect, useState } from 'react';
import { t } from '../ui/i18n/index.js';
import { debugRows } from './debugStats.js';
import { useFrameRate } from './useFrameRate.js';

const POLL_MS = 500;

/** Compact diagnostic overlay enabled via ar.html?debug for phone field reports. */
export function DebugOverlay({ getStats, harmony, lightMs, wakeLock, melody, players }) {
  const fps = useFrameRate(true);
  const [stats, setStats] = useState(() => getStats());

  useEffect(() => {
    setStats(getStats());
    const timer = setInterval(() => setStats(getStats()), POLL_MS);
    return () => clearInterval(timer);
  }, [getStats]);

  const rows = debugRows({
    fps,
    stats,
    harmony,
    lightMs,
    wakeLock,
    isolated: Boolean(globalThis.crossOriginIsolated),
    melody,
    players,
  });

  return (
    <aside className="ar-debug" aria-label={t('ar.debug.title')}>
      <dl>
        {rows.map((row) => (
          <div key={row.id} data-debug={row.id}>
            <dt>{t(row.labelKey)}</dt>
            <dd>{row.value}</dd>
          </div>
        ))}
      </dl>
    </aside>
  );
}

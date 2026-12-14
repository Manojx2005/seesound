import { useMemo, useRef } from 'react';
import { findProgression } from '../progressions/corpus.js';
import { t, useLang } from '../ui/i18n/index.js';
import { beatsUntil, segmentIndexAt } from './chart.js';
import { ChordCard } from './ChordCard.jsx';
import { FileLane, LiveLane, usePlayhead } from './ChordLane.jsx';
import { ColorChart } from './ColorChart.jsx';
import { predictNext } from './predict.js';

/** Now / next for a charted file at a play position. */
export function fileMoment(chart, time) {
  const { segments, beatSeconds } = chart;
  const index = segmentIndexAt(segments, time);
  const nextIndex = index >= 0 ? index + 1 : segments.findIndex((segment) => segment.start > time);
  const now = segments[index] ?? null;
  const next = nextIndex >= 0 ? segments[nextIndex] ?? null : null;
  let hint = null;
  if (next && now) {
    const beats = beatsUntil(now, time, beatSeconds);
    hint = beats ? t('learn.inBeats', { count: beats }) : t('learn.inSeconds', { s: (now.end - time).toFixed(1) });
  } else if (next) {
    hint = t('learn.inSeconds', { s: (next.start - time).toFixed(1) });
  }
  return { index, now, next, hint };
}

function modeText({ isFile, chartStatus, isListening }) {
  if (isFile) return t('learn.modeFile');
  if (chartStatus === 'working') return t('learn.working');
  if (chartStatus === 'error') return t('learn.chartError');
  return isListening ? t('learn.modeLive') : t('learn.idle');
}

const HINT_KEYS = {
  pattern: 'learn.pattern', theory: 'learn.theory', corpus: 'progressions.corpus', song: 'progressions.song',
};

function progressionText(progression, error) {
  if (error) return t('progressions.error');
  if (!progression) return '';
  const degrees = progression.degrees.join('–');
  const examples = progression.examples.slice(0, 2).map(({ title, artist }) => t('progressions.example', { title, artist })).join(' / ');
  return t(examples ? 'progressions.alsoIn' : 'progressions.count', { degrees, examples, count: progression.songCount });
}

/**
 * Play along with colours instead of a score: the chord now, the chord coming next, a lane of
 * colours, and the chart of what each colour means. Files are charted ahead; live sound is predicted.
 */
export function PlayAlong({ harmony, isListening, chart, player, songSequence = null, progressionError = false }) {
  useLang();
  const trackRef = useRef(null);
  const isFile = chart.status === 'ready' && Boolean(player) && chart.chart.segments.length > 0;
  const time = usePlayhead(isFile ? player : null, trackRef);

  const live = !isFile && isListening ? harmony.changes.at(-1) ?? null : null;
  const predicted = useMemo(() => live ? predictNext(harmony.changes, harmony.key, { songSequence }) : null,
    [live, harmony.changes, harmony.key, songSequence]);
  const moment = isFile ? fileMoment(chart.chart, time) : null;
  const musicalKey = isFile ? chart.chart.key : harmony.key;
  const now = isFile ? moment.now : live;
  const next = isFile ? moment.next : predicted;
  const hint = isFile ? moment.hint : predicted && t(predicted.fromCover ? 'progressions.cover' : HINT_KEYS[predicted.basis]);
  const recent = isFile && moment.index >= 0 ? chart.chart.segments.slice(Math.max(0, moment.index - 3), moment.index + 1)
    : live ? harmony.changes : [];
  const progression = progressionText(findProgression(recent, musicalKey), progressionError);

  return (
    <main className="learn-view" id="view-learn" role="tabpanel" aria-labelledby="tab-learn">
      <section className="panel learn-panel" aria-label={t('nav.learn')}>
        <p className="learn-mode" role="status">{modeText({ isFile, chartStatus: chart.status, isListening })}</p>
        <div className="learn-cards">
          <ChordCard title={t('learn.now')} chord={now} musicalKey={musicalKey} />
          <ChordCard title={t('learn.next')} chord={next} musicalKey={musicalKey} hint={hint} isGuess={!isFile && Boolean(next)} />
        </div>
        <p className="learn-progression" title={progression || undefined}>{progression}</p>
        {isFile
          ? <FileLane segments={chart.chart.segments} trackRef={trackRef} currentIndex={moment.index} />
          : <LiveLane changes={isListening ? harmony.changes : []} next={predicted} />}
      </section>
      <section className="panel">
        <ColorChart musicalKey={musicalKey} current={now} />
      </section>
    </main>
  );
}

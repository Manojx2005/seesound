import { useMemo, useRef } from 'react';
import { findProgression } from '../progressions/corpus.js';
import { t, useLang } from '../ui/i18n/index.js';
import { keyLabel } from '../ui/i18n/terms.js';
import { CAPO_FRETS, transposeChord, transposeKey, useCapoSetting } from './capo.js';
import { beatsUntil, segmentIndexAt } from './chart.js';
import { ChordCard } from './ChordCard.jsx';
import { FileLane, LiveLane, usePlayhead } from './ChordLane.jsx';
import { ColorChart } from './ColorChart.jsx';
import { HowToPlay } from './ChordDiagram.jsx';
import { PracticeBar } from './PracticeBar.jsx';
import { predictNext } from './predict.js';
import { LearnLyrics } from './LearnLyrics.jsx';
import { songPosition } from '../song/schedule.js';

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

function CapoPicker({ capo, onChange, soundingKey }) {
  return (
    <div className="learn-capo-wrap">
      {capo > 0 && soundingKey && (
        <span className="learn-capo-sounding">{t('learn.capoSounding', { key: keyLabel(soundingKey.label) })}</span>
      )}
      <label className="learn-capo">
        <span>{t('learn.capo')}</span>
        <select aria-label={t('learn.capo')} value={capo} onChange={(event) => onChange(Number(event.target.value))}>
          {CAPO_FRETS.map((fret) => (
            <option key={fret} value={fret}>{fret === 0 ? t('learn.capoOff') : t('learn.capoFret', { fret })}</option>
          ))}
        </select>
      </label>
    </div>
  );
}

/**
 * Play along with colours instead of a score: the chord now, the chord coming next, a lane of
 * colours, and the chart of what each colour means. Files are charted ahead; live sound is predicted.
 */
export function PlayAlong({ harmony, isListening, chart, player, libraryMatch, match, lyrics, fileName, songSequence = null, progressionError = false }) {
  useLang();
  const trackRef = useRef(null);
  const [capo, setCapo] = useCapoSetting();
  const fileChart = player && chart.status === 'ready' && chart.chart.segments.length ? chart.chart : null;
  // A fresh fingerprint resets the clock every three seconds. Allow a few missed checks.
  const clock = useMemo(() => libraryMatch && ({
    get currentTime() { return libraryMatch.position + (Date.now() - libraryMatch.identifiedAt) / 1000; },
  }), [libraryMatch]);
  const localChart = !player && isListening && libraryMatch?.chart?.segments.length
    && Date.now() - libraryMatch.identifiedAt < 10000 && clock.currentTime < libraryMatch.song.durationMs / 1000
    ? libraryMatch.chart : null;
  const timed = fileChart ?? localChart;
  const liveClock = useMemo(() => match && ({
    get currentTime() { return songPosition(match, Date.now()) ?? 0; },
  }), [match]);
  const follow = isListening && match && songPosition(match, Date.now()) != null;
  const time = usePlayhead(player ?? (localChart ? clock : follow ? liveClock : null), trackRef);
  const stale = !player && match?.libraryId && Date.now() - match.identifiedAt >= 10000;

  const live = !timed && isListening ? harmony.changes.at(-1) ?? null : null;
  const predicted = useMemo(() => (live ? predictNext(harmony.changes, harmony.key, { songSequence }) : null),
    [live, harmony.changes, harmony.key, songSequence]);
  const moment = timed ? fileMoment(timed, time) : null;
  const rawKey = timed ? timed.key : harmony.key;
  const musicalKey = useMemo(() => transposeKey(rawKey, capo), [rawKey, capo]);
  const now = transposeChord(timed ? moment.now : live, capo, musicalKey);
  const next = transposeChord(timed ? moment.next : predicted, capo, musicalKey);
  const hint = timed ? moment.hint : predicted && t(predicted.fromCover ? 'progressions.cover' : HINT_KEYS[predicted.basis]);
  const recent = timed && moment.index >= 0 ? timed.segments.slice(Math.max(0, moment.index - 3), moment.index + 1)
    : live ? harmony.changes : [];
  const progression = progressionText(findProgression(recent, rawKey), progressionError);
  const shownSegments = useMemo(
    () => (timed ? timed.segments.map((s) => transposeChord(s, capo, musicalKey)) : null),
    [timed, capo, musicalKey],
  );
  const shownChanges = useMemo(
    () => (isListening ? harmony.changes.map((c) => transposeChord(c, capo, musicalKey)) : []),
    [isListening, harmony.changes, capo, musicalKey],
  );

  return (
    <main className="learn-view" id="view-learn" role="tabpanel" aria-labelledby="tab-learn">
      <section className="panel learn-panel" aria-label={t('nav.learn')}>
        <div className="learn-top-bar">
          <p className="learn-mode" role="status">{localChart ? t('progressions.libraryMode')
            : modeText({ isFile: Boolean(fileChart), chartStatus: chart.status, isListening })}</p>
          <CapoPicker capo={capo} onChange={setCapo} soundingKey={rawKey} />
        </div>
        <div className="learn-cards">
          <ChordCard title={t('learn.now')} chord={now} musicalKey={musicalKey} />
          <ChordCard title={t('learn.next')} chord={next} musicalKey={musicalKey} hint={hint} isGuess={!timed && Boolean(next)} />
        </div>
        <p className="learn-progression" title={progression || undefined}>{progression}</p>
        {shownSegments
          ? <FileLane segments={shownSegments} trackRef={trackRef} currentIndex={moment.index} />
          : <LiveLane changes={shownChanges} next={next} />}
        {fileChart && <PracticeBar player={player} segments={fileChart.segments} currentIndex={moment.index} />}
        {!stale && <LearnLyrics song={match?.song} fileName={fileName} fallback={lyrics}
          time={player || localChart || follow ? time : null} segments={shownSegments ?? undefined} />}
      </section>
      <div className="learn-side">
        <HowToPlay now={now} next={next} musicalKey={musicalKey} />
        <details className="panel learn-chart-details">
          <summary>{t('chart.title')}</summary>
          <ColorChart musicalKey={musicalKey} current={now} showTitle={false} />
        </details>
      </div>
    </main>
  );
}

import { memo, useMemo, useRef, useState } from 'react';
import { chordColor } from '../harmony/colors.js';
import { chordStyle } from '../harmony/ink.js';
import { shortName } from '../harmony/theory.js';
import { usePalette } from '../hooks/usePalette.js';
import { Icon } from '../ui/icons.jsx';
import { Sheet } from '../ui/Sheet.jsx';
import { BeatDots } from '../visual/LiveStage.jsx';
import { useListeningParts } from '../harmony/listening.js';
import { findProgression } from '../progressions/corpus.js';
import { t, useLang } from '../ui/i18n/index.js';
import { transposeChord, transposeKey, useCapoSetting } from './capo.js';
import { CapoStepper } from './CapoStepper.jsx';
import { beatsUntil, segmentIndexAt } from './chartTime.js';
import { ChordCard } from './ChordCard.jsx';
import { FileLane, LiveLane, usePlayhead } from './ChordLane.jsx';
import { ChordNotes } from './ChordNotes.jsx';
import { NoteColours } from './NoteColours.jsx';
import { ChordDiagram, InstrumentSwitch, useInstrument } from './ChordDiagram.jsx';
import { PracticeBar } from './PracticeBar.jsx';
import { predictNext } from './predict.js';
import { LearnLyrics } from './LearnLyrics.jsx';
import { heardChart } from '../score/songScore.js';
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

/** One short line under the chord when something needs saying; nothing while all is well. */
function modeText({ isTimed, isSilent, chartStatus, isListening }) {
  if (isSilent) return t('saved.note');
  if (isTimed) return null;
  if (chartStatus === 'working') return t('learn.working');
  if (chartStatus === 'error') return t('learn.chartError');
  return isListening ? null : t('learn.idle');
}

/** Which beat of the current chord is sounding (1, 2, …), or 0 without a chart or a beat length. */
export function beatOfChord(chart, time) {
  const segment = chart?.segments[segmentIndexAt(chart.segments, time)];
  return segment && chart.beatSeconds > 0 ? Math.floor((time - segment.start) / chart.beatSeconds) + 1 : 0;
}

const NO_SEGMENTS = [];
const LEAST_HEARD = 4; // chords heard live, before they are worth practising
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

/** Every chord of a charted song on one page, in order. */
const SongSheet = memo(function SongSheet({ segments }) {
  useLang();
  usePalette();
  return (
    <details className="fold song-sheet">
      <summary>{t('learn.songSheet')}<small>{t('learn.songSheetNote')}</small></summary>
      <ol>{segments.map((segment) => <li key={segment.start} style={chordStyle(chordColor(segment))}>{shortName(segment)}</li>)}</ol>
    </details>
  );
});

/**
 * Play along with colours instead of a score: the chord now, the one to get ready for, and a lane of what comes.
 * onPractise(chart): practise the chords by themselves; without a chart, those heard so far.
 * Lyrics and what the colours mean open beside it. Files are charted ahead; live sound is predicted.
 */
export function PlayAlong({ harmony, isListening, chart, player, libraryMatch, match, lyrics, fileName, songSequence = null, progressionError = false, isSaved = false, onScore = null, onPractise = null }) {
  useLang();
  const trackRef = useRef(null);
  const [panel, setPanel] = useState(null); // null | 'lyrics' | 'colours'
  const [capo, setCapo] = useCapoSetting();
  const [instrument, setInstrument] = useInstrument();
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

  // A saved song has no live beat, so its dots count from the start of each chord.
  const savedBeat = isSaved ? beatOfChord(fileChart, time) : 0;
  const live = !timed && isListening ? harmony.changes.at(-1) ?? null : null;
  const predicted = useMemo(() => (live ? predictNext(harmony.changes, harmony.key, { songSequence }) : null),
    [live, harmony.changes, harmony.key, songSequence]);
  const moment = timed ? fileMoment(timed, time) : null;
  const rawKey = timed ? timed.key : harmony.key;
  const musicalKey = useMemo(() => transposeKey(rawKey, capo), [rawKey, capo]);
  // Stable between chords: the playhead renders this view several times a second.
  const soundingNow = timed ? moment.now : live;
  const soundingNext = timed ? moment.next : predicted;
  const now = useMemo(() => transposeChord(soundingNow, capo, musicalKey), [soundingNow, capo, musicalKey]);
  const next = useMemo(() => transposeChord(soundingNext, capo, musicalKey), [soundingNext, capo, musicalKey]);
  const nextReason = predicted && t(predicted.fromCover ? 'progressions.cover' : HINT_KEYS[predicted.basis]);
  const recent = timed && moment.index >= 0 ? timed.segments.slice(Math.max(0, moment.index - 3), moment.index + 1)
    : live ? harmony.changes : [];
  useListeningParts(); // a saved song's progression is known once the counted songs are here
  const progression = progressionText(findProgression(recent, rawKey), progressionError);
  const shownSegments = useMemo(
    () => (timed ? timed.segments.map((s) => transposeChord(s, capo, musicalKey)) : null),
    [timed, capo, musicalKey],
  );
  const shownChanges = useMemo(
    () => (isListening ? harmony.changes.map((c) => transposeChord(c, capo, musicalKey)) : []),
    [isListening, harmony.changes, capo, musicalKey],
  );

  const status = modeText({ isTimed: Boolean(timed), isSilent: isSaved, chartStatus: chart.status, isListening });
  const practisable = timed ?? (harmony.changes.length >= LEAST_HEARD ? harmony.changes : null);
  const practise = () => onPractise(timed ?? heardChart(harmony.changes, { key: harmony.key, bpm: harmony.bpm }));
  const toggle = (id) => setPanel(panel === id ? null : id);

  return (
    <main className={panel === 'lyrics' ? 'learn-view has-lyrics' : 'learn-view'} id="view-learn" role="tabpanel" aria-labelledby="tab-learn">
      <h1 className="sr-only">{t('learn.title')}</h1>
      <section className="learn-stage" aria-label={t('nav.learn')}>
        <ChordCard title={t('learn.now')} chord={now} musicalKey={musicalKey} beat={<BeatDots count={isListening ? harmony.count : savedBeat} />}
          hint={status && <span role="status">{status}</span>} diagram={<ChordDiagram chord={now} instrument={instrument} />} />
        <ChordCard isNext title={t('learn.next')} chord={next} musicalKey={musicalKey} hint={moment?.hint} isGuess={!timed && Boolean(next)}
          diagram={<ChordDiagram chord={next} instrument={instrument} size="small" />} />
      </section>
      {shownSegments
        ? <FileLane segments={shownSegments} trackRef={trackRef} currentIndex={moment.index} />
        : <LiveLane changes={shownChanges} next={next} />}
      <div className="learn-controls">
        {onScore && <button type="button" className="pill is-quiet" onClick={onScore}><Icon name="score" />{t('score.title')}</button>}
        {onPractise && <button type="button" className="pill is-quiet" disabled={!practisable} onClick={practise}>{t('learn.practise')}</button>}
        <InstrumentSwitch instrument={instrument} onChange={setInstrument} />
        {player && <PracticeBar key={fileChart ? 'file' : 'live'} player={fileChart ? player : null} segments={fileChart?.segments ?? NO_SEGMENTS} currentIndex={moment?.index ?? -1} />}
        <CapoStepper capo={capo} onChange={setCapo} />
        <button type="button" className="pill is-quiet" aria-expanded={panel === 'lyrics'} onClick={() => toggle('lyrics')}><Icon name="words" />{t('learn.lyrics')}</button>
        <button type="button" className="pill is-quiet" aria-expanded={panel === 'colours'} onClick={() => toggle('colours')}><Icon name="drop" />{t('learn.noteColours')}</button>
      </div>
      {panel === 'lyrics' && (
        <Sheet title={t('learn.lyrics')} isModal={false} className="is-narrow" onClose={() => setPanel(null)}>
          {!stale && <LearnLyrics song={match?.song} fileName={fileName} fallback={lyrics}
            time={player || localChart || follow ? time : null} segments={shownSegments ?? undefined} />}
          {shownSegments && <SongSheet segments={shownSegments} />}
        </Sheet>
      )}
      {panel === 'colours' && (
        <Sheet title={t('learn.noteColours')} className="is-narrow" onClose={() => setPanel(null)}>
          <ChordNotes chord={now} musicalKey={musicalKey} soundingKey={rawKey} capo={capo} nextReason={nextReason} progression={progression} />
          <NoteColours musicalKey={musicalKey} now={now} />
        </Sheet>
      )}
    </main>
  );
}

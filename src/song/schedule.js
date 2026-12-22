// When to (re-)identify the song, and where we are in it. Pure functions.

export const SONG_ID = Object.freeze({
  clipSeconds: 12, // audio sent per identification (AudioTag: at least 5 s, 15–30 s ideal)
  clipRate: 8000, // AudioTag's native format: 8 kHz mono WAV (smaller upload, faster answer)
  retryNoMatchMs: 20000, // try again soon after "no match" (maybe the intro was too quiet)…
  maxQuickRetries: 3, // …a few times, then slow down to save the free quota
  slowRetryMs: 60000,
  recheckMs: 150000, // with a match, check again at the latest after this (DJ sets, medleys)
  endGraceSeconds: 4, // re-identify a little after the matched song should have ended
  verifyDelayMs: 6000, // a first match is only a candidate until a second one ~6 s later agrees
  timecodeToleranceSeconds: 6, // how far the second timecode may drift from where the song should be
});

export const sameSong = (a, b) => a.title.toLowerCase() === b.title.toLowerCase() && a.artist.toLowerCase() === b.artist.toLowerCase();

/**
 * Does a second identification confirm the candidate? Same song, and its
 * timecode moved forward by about the time that passed (catches false matches
 * on loops and generic beats, which don't line up over time).
 * candidate / next: { song, clipStartedAt }
 */
export function confirmsCandidate(candidate, next, config = SONG_ID) {
  if (!candidate || !next || !sameSong(candidate.song, next.song)) return false;
  if (candidate.libraryId !== next.libraryId) return false;
  const { timecode: t1 } = candidate.song;
  const { timecode: t2 } = next.song;
  if (t1 == null || t2 == null) return true; // nothing to compare: same song twice is good enough
  const expected = t1 + (next.clipStartedAt - candidate.clipStartedAt) / 1000;
  return Math.abs(t2 - expected) <= config.timecodeToleranceSeconds;
}

/** True once a matched song should have finished (so it's no longer what's playing). */
export function hasSongEnded(match, now, config = SONG_ID) {
  const position = songPosition(match, now);
  return Boolean(match?.song.durationMs) && position != null && position > match.song.durationMs / 1000 + config.endGraceSeconds;
}

/** Current position in the matched song (s), or null. clipStartedAt = when the sent clip began. */
export function songPosition(match, now) {
  if (match?.getPosition) return match.getPosition(); // files: the player knows exactly where it is
  if (!match || match.song.timecode == null) return null;
  return match.song.timecode + (now - match.clipStartedAt) / 1000;
}

/**
 * Timestamp (ms) of the next automatic identification, or null for "not now".
 * state: { enabled, isBlocked, status, lastAttemptAt, noMatchStreak, match }
 */
export function nextIdentifyAt(state, config = SONG_ID) {
  const { enabled, isBlocked, status, lastAttemptAt, noMatchStreak, match } = state;
  if (!enabled || isBlocked || status === 'identifying') return null;
  if (lastAttemptAt == null) return 0;
  if (status === 'candidate' && state.candidate) {
    // Guesses that keep disagreeing (e.g. a loop that resembles many tracks) back off like no-matches.
    return state.candidate.identifiedAt + (noMatchStreak < config.maxQuickRetries ? config.verifyDelayMs : config.slowRetryMs);
  }
  if (status === 'no-match') return lastAttemptAt + (noMatchStreak < config.maxQuickRetries ? config.retryNoMatchMs : config.slowRetryMs);
  if (status === 'match' && match) {
    const recheck = match.identifiedAt + config.recheckMs;
    const { durationMs, timecode } = match.song;
    if (durationMs && timecode != null) {
      const songEnd = match.clipStartedAt + (durationMs / 1000 - timecode + config.endGraceSeconds) * 1000;
      return Math.min(songEnd, recheck);
    }
    return recheck;
  }
  return lastAttemptAt + config.slowRetryMs; // after a temporary error
}

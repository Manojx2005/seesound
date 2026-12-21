// Where the AR view hears music from. Pure.
//   microphone: a band, or a speaker in the room
//   song:       a music file chosen on this phone or computer, played by SeeSound itself (heard exactly)
//   computer:   this computer's own sound (a YouTube tab, Spotify, any app), shared through the browser, no microphone
//   demo:       the built-in progression
// Phones pause or lower other apps' music when a page opens the microphone, so music on the phone itself is played
// as a song instead.

export const SOURCES = Object.freeze(['microphone', 'song', 'computer', 'demo']);

/** Browser voice processing would distort music, so it is all off, as for the microphone. */
const VOICE_PROCESSING_OFF = Object.freeze({ echoCancellation: false, noiseSuppression: false, autoGainControl: false });

/**
 * getDisplayMedia options for sharing this computer's sound. Chrome needs video in the request; the video track is
 * dropped at once. systemAudio 'include' offers "Share system audio" for a whole screen; tabs offer "Share tab audio".
 */
export const COMPUTER_AUDIO_REQUEST = Object.freeze({
  video: true,
  audio: VOICE_PROCESSING_OFF,
  systemAudio: 'include',
  selfBrowserSurface: 'exclude',
  surfaceSwitching: 'include',
});

/** True where this computer's sound can be shared: a browser with getDisplayMedia, not a phone (phones have none). */
export function canShareComputerAudio(nav = globalThis.navigator, isTouch = false) {
  return !isTouch && typeof nav?.mediaDevices?.getDisplayMedia === 'function';
}

/** A computer's sound keeps playing while the person looks at another tab, so listening must not pause then. */
export const keepsListeningWhenHidden = (source) => source === 'computer';

/** Asks to share this computer's sound; resolves to a stream with only its audio, or throws a SourceError. */
export async function shareComputerAudio(mediaDevices = globalThis.navigator?.mediaDevices) {
  let stream;
  try {
    stream = await mediaDevices.getDisplayMedia(COMPUTER_AUDIO_REQUEST);
  } catch (error) {
    throw sourceError(error?.name === 'NotAllowedError' ? 'ar.computer.cancelled' : 'ar.computer.failed', error);
  }
  stream.getVideoTracks().forEach((track) => {
    track.stop();
    stream.removeTrack?.(track);
  });
  if (stream.getAudioTracks().length === 0) throw sourceError('ar.computer.noAudio');
  return stream;
}

/** An error with a translation key the AR start screen can show. */
export function sourceError(key, cause = null) {
  return Object.assign(new Error(key), { name: 'SourceError', key, cause });
}

/** Accepts audio files only (by type, or by extension when the browser gives no type). */
export function isAudioFile(file) {
  if (!file) return false;
  if (file.type) return file.type.startsWith('audio/') || file.type === 'video/mp4';
  return /\.(mp3|m4a|aac|wav|flac|ogg|oga|opus|webm)$/i.test(file.name ?? '');
}

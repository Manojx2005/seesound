import { useCallback, useEffect, useRef } from 'react';
import { createAudioEngine } from '../../audio/audioEngine.js';
import { NEW_VOICE, hearVoice, voicePitch } from './voice.js';

const WINDOW_S = 0.085; // two capture blocks: the sound one reading is made from

/** Which message explains a microphone that did not open. */
export function voiceError(error) {
  if (error?.name === 'NotAllowedError') return 'error.micBlocked';
  if (error?.name === 'NotFoundError') return 'glider.noMic';
  return 'glider.unsupported';
}

/**
 * Listens to one voice. voice.current is the latest reading (see hearVoice). open() must be called from a tap; it
 * rejects when there is no microphone. close() lets go of the microphone and keeps what was learned about the voice.
 */
export function useVoice() {
  const voice = useRef(NEW_VOICE);
  const engine = useRef(null);
  const run = useRef(0);

  const close = useCallback(() => {
    run.current += 1;
    const old = engine.current;
    engine.current = null;
    old?.stop();
    Promise.resolve(old?.close()).catch(() => {}); // already closed
    voice.current = { ...voice.current, recent: [], height: null, midi: null };
  }, []);

  const open = useCallback(async () => {
    close();
    const id = run.current;
    const Context = globalThis.AudioContext ?? globalThis.webkitAudioContext;
    if (!Context || !navigator.mediaDevices?.getUserMedia) throw new Error('no microphone support');
    const context = new Context(); // made inside the tap: iPhone needs that
    context.resume?.().catch(() => {});
    let sound = new Float32Array(0);
    const onChunk = (chunk) => {
      const joined = new Float32Array(sound.length + chunk.length);
      joined.set(sound);
      joined.set(chunk, sound.length);
      sound = joined.slice(-Math.ceil(context.sampleRate * WINDOW_S));
      voice.current = hearVoice(voice.current, voicePitch(sound, context.sampleRate));
    };
    let next = null;
    try {
      next = await createAudioEngine({ onChunk, context });
      await next.useMicrophone(null);
    } catch (error) {
      next?.stop();
      context.close?.().catch(() => {});
      throw error;
    }
    if (id !== run.current) { // closed while the permission question was open
      next.stop();
      next.close();
      return false;
    }
    engine.current = next;
    return true;
  }, [close]);

  useEffect(() => close, [close]);
  return { voice, open, close };
}

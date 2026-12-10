import { useEffect, useRef, useState } from 'react';
import { decodeFile } from '../audio/decode.js';
import { encodeWav } from '../song/wav.js';
import { beatColor } from '../harmony/colors.js';

const ENDPOINT = import.meta.env.BASE_URL + 'api/file-analysis';
const EMPTY = Object.freeze({});

export function useFileAnalysis(file) {
  const [enabled, setEnabled] = useState(false);
  const [state, setState] = useState(null);
  const request = useRef(null);
  useEffect(() => {
    if (!file) return;
    const abort = new AbortController();
    fetch(ENDPOINT, { signal: abort.signal }).then((reply) => reply.ok ? reply.json() : null)
      .then((data) => { if (!abort.signal.aborted) setEnabled(data?.enabled === true); }).catch(() => {});
    return () => {
      abort.abort();
      request.current?.abort();
      request.current = null;
      // enabled is kept: the server does not change with the file, and resetting it made the panel blink.
    };
  }, [file]);
  const current = state?.file === file ? state : null;

  async function analyze(mode) {
    if (!file || request.current) return;
    const abort = new AbortController();
    request.current = abort;
    setState((prev) => ({ file, mode, busy: true, results: prev?.file === file ? prev.results : EMPTY }));
    try {
      const { samples, seconds } = await decodeFile(file, 48000);
      if (abort.signal.aborted) return;
      if (seconds > 300) throw new Error('length');
      const reply = await fetch(ENDPOINT + '?mode=' + mode, {
        method: 'POST', headers: { 'Content-Type': 'audio/wav' }, body: encodeWav(samples, 48000), signal: abort.signal,
      });
      const value = await reply.json();
      if (!reply.ok) throw new Error(value.error === 'length' ? 'length' : 'analysis');
      if (!abort.signal.aborted) {
        setState((prev) => ({ file, mode, results: { ...(prev?.file === file ? prev.results : EMPTY), [mode]: value } }));
      }
    } catch (error) {
      if (!abort.signal.aborted) {
        setState((prev) => ({
          file, mode, results: prev?.file === file ? prev.results : EMPTY,
          error: error.message === 'length' ? 'length' : 'failed',
        }));
      }
    } finally {
      if (request.current === abort) request.current = null;
    }
  }

  return { enabled, analyze, busy: current?.busy ?? false, mode: current?.mode,
    error: current?.error, results: current?.results ?? EMPTY };
}

/** Cross the predicted positions on the media clock, including after a seek or replay. */
export function useFileBeat(player, beats, harmony, enabled) {
  const [beat, setBeat] = useState(null);
  const latest = useRef(harmony);
  latest.current = harmony;
  useEffect(() => {
    setBeat(null);
    if (!enabled || !player || !beats?.length) return;
    let previous = player.currentTime;
    let animation;
    const followSeek = () => { previous = player.currentTime; };
    player.addEventListener('seeked', followSeek);
    function poll() {
      const current = player.currentTime;
      if (!player.paused && !player.seeking && current > previous && current - previous < .5) {
        const index = beats.findLastIndex((time) => time <= current && time > previous);
        if (index >= 0) {
          const nextGap = beats[index + 1] - beats[index];
          const prevGap = index > 0 ? beats[index] - beats[index - 1] : NaN;
          const interval = nextGap > 0 ? nextGap : prevGap;
          setBeat({ id: performance.now(), color: beatColor(latest.current) ?? '#f4f1ea', bpm: interval > 0 ? 60 / interval : null });
        }
      }
      previous = current;
      animation = requestAnimationFrame(poll);
    }
    animation = requestAnimationFrame(poll);
    return () => {
      player.removeEventListener('seeked', followSeek);
      cancelAnimationFrame(animation);
    };
  }, [beats, enabled, player]);
  return beat;
}

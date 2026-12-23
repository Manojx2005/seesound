// Routes either a microphone or an audio file through a capture worklet.
// Microphone audio is never sent to the speakers (that would cause feedback);
// file audio is, so you can hear what is being analysed.
import { hasClippedChannel, mixToMono } from './loudness.js';
import { stereoStats } from '../sound/extractors/space.js';

// Browser voice processing would distort music and fight quiet signals, so turn it all off.
const VOICE_PROCESSING_OFF = Object.freeze({ echoCancellation: false, noiseSuppression: false, autoGainControl: false });

/** getUserMedia constraints for a chosen input (or the system default). */
export function micConstraints(deviceId) {
  return { audio: { ...VOICE_PROCESSING_OFF, ...(deviceId ? { deviceId: { exact: deviceId } } : {}) } };
}

/** Audio inputs as [{ id, label }]. Labels are blank until mic permission has been granted once. */
export async function listAudioInputs() {
  if (!navigator.mediaDevices?.enumerateDevices) return [];
  const devices = await navigator.mediaDevices.enumerateDevices();
  return devices
    .filter((device) => device.kind === 'audioinput' && device.deviceId)
    .map((device, i) => ({ id: device.deviceId, label: device.label || `Microphone ${i + 1}` }));
}

export async function createAudioEngine({ onChunk, context }) {
  const ctx = context ?? new AudioContext();
  await ctx.audioWorklet.addModule(`${import.meta.env.BASE_URL}capture-worklet.js`);

  const capture = new AudioWorkletNode(ctx, 'capture-processor', { channelCountMode: 'max' });
  let audible = false;
  capture.port.onmessage = ({ data: { channels, endFrame } }) => {
    const endTime = endFrame / ctx.sampleRate;
    const capturedAt = performance.now() + (endTime - ctx.currentTime) * 1000;
    const output = audible ? ctx.getOutputTimestamp?.() : null;
    const presentAt = output?.performanceTime > 0
      ? output.performanceTime + (endTime - output.contextTime) * 1000 : capturedAt;
    onChunk(mixToMono(channels), {
      clipped: hasClippedChannel(channels),
      stereo: stereoStats(channels, !audible),
      capturedAt,
      presentAt,
    });
  };

  // A worklet only runs while connected to the output, so feed it into a muted gain.
  const mute = ctx.createGain();
  mute.gain.value = 0;
  capture.connect(mute).connect(ctx.destination);

  const heard = ctx.createGain(); // everything listened to, for a recording; it never reaches the speakers

  let teardown = () => {};
  let speaker = null; // what is heard of a file, apart from what is analysed
  let turn = 0; // goes up whenever the source changes, so a source that opens late knows it is no longer wanted

  function stop() {
    turn += 1;
    teardown();
    teardown = () => {};
    audible = false;
  }

  /** Throws once another source, or stop(), has taken over from the one that was opening. */
  function assertCurrent(mine) {
    if (mine !== turn) throw new DOMException('Another source was chosen', 'AbortError');
  }

  /** Returns the label of the input actually opened. Stopped while the permission question is open: the microphone is let go. */
  async function useMicrophone(deviceId = null) {
    stop();
    const mine = turn;
    await ctx.resume();
    assertCurrent(mine);
    const stream = await navigator.mediaDevices.getUserMedia(micConstraints(deviceId));
    if (mine !== turn) stream.getTracks().forEach((track) => track.stop());
    assertCurrent(mine);
    const source = ctx.createMediaStreamSource(stream);
    source.connect(capture);
    source.connect(heard);
    teardown = () => {
      source.disconnect();
      stream.getTracks().forEach((track) => track.stop());
    };
    return stream.getAudioTracks()[0]?.label ?? '';
  }

  /** Returns a new <audio> element (a media element can only be wired up once). */
  async function useFile(file) {
    stop();
    const mine = turn;
    await ctx.resume();
    assertCurrent(mine);
    const url = URL.createObjectURL(file);
    const element = new Audio(url);
    const source = ctx.createMediaElementSource(element);
    audible = true;
    source.connect(capture);
    source.connect(heard);
    speaker = ctx.createGain();
    source.connect(speaker);
    speaker.connect(ctx.destination);
    teardown = () => {
      element.pause();
      source.disconnect();
      URL.revokeObjectURL(url);
      element.remove();
    };
    await element.play();
    return element;
  }

  /**
   * A stream that is already audible elsewhere, such as this computer's own sound shared with getDisplayMedia.
   * Analysed only, never played again (the person already hears it). Stopping ends the share.
   */
  async function useStream(stream) {
    stop();
    const mine = turn;
    await ctx.resume();
    if (mine !== turn) stream.getTracks().forEach((track) => track.stop());
    assertCurrent(mine);
    const source = ctx.createMediaStreamSource(stream);
    source.connect(capture);
    source.connect(heard);
    teardown = () => {
      source.disconnect();
      stream.getTracks().forEach((track) => track.stop());
    };
    return stream.getAudioTracks()[0]?.label ?? '';
  }

  /** Generated PCM reference. It takes the same capture route as real sources. */
  async function useBuffer(samples, isCurrent, onEnded) {
    stop();
    await ctx.resume();
    if (!isCurrent()) return;
    const buffer = ctx.createBuffer(1, samples.length, ctx.sampleRate);
    buffer.copyToChannel(samples, 0);
    const source = ctx.createBufferSource();
    audible = true;
    source.buffer = buffer;
    source.connect(capture);
    source.connect(heard);
    source.connect(ctx.destination);
    source.onended = () => {
      source.disconnect();
      onEnded?.();
    };
    source.start();
    teardown = () => {
      source.onended = null;
      source.stop();
      source.disconnect();
    };
  }

  /** Silences the file for the listener; it is still analysed. */
  function setMuted(isMuted) {
    if (speaker) speaker.gain.value = isMuted ? 0 : 1;
  }

  /** The sound being listened to, for recording. It follows a change of source. Call close() when done. */
  function openRecording() {
    const output = ctx.createMediaStreamDestination();
    heard.connect(output);
    return { stream: output.stream, close: () => heard.disconnect(output) };
  }

  return { openRecording, setMuted, sampleRate: ctx.sampleRate, context: ctx, useMicrophone, useFile, useStream, useBuffer, stop, close: () => ctx.close() };
}

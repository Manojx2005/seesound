// Routes either the microphone or an audio file through a capture worklet.
// Microphone audio is never sent to the speakers (that would cause feedback);
// file audio is, so you can hear what is being analysed.

const MIC_CONSTRAINTS = Object.freeze({
  audio: {
    // Browser voice processing would distort music, so turn it all off.
    echoCancellation: false,
    noiseSuppression: false,
    autoGainControl: false,
  },
});

export async function createAudioEngine({ onChunk }) {
  const ctx = new AudioContext();
  await ctx.audioWorklet.addModule(`${import.meta.env.BASE_URL}capture-worklet.js`);

  const capture = new AudioWorkletNode(ctx, 'capture-processor');
  capture.port.onmessage = (event) => onChunk(event.data);

  // A worklet only runs while connected to the output, so feed it into a muted gain.
  const mute = ctx.createGain();
  mute.gain.value = 0;
  capture.connect(mute).connect(ctx.destination);

  let teardown = () => {};

  function stop() {
    teardown();
    teardown = () => {};
  }

  async function useMicrophone() {
    stop();
    await ctx.resume();
    const stream = await navigator.mediaDevices.getUserMedia(MIC_CONSTRAINTS);
    const source = ctx.createMediaStreamSource(stream);
    source.connect(capture);
    teardown = () => {
      source.disconnect();
      stream.getTracks().forEach((track) => track.stop());
    };
  }

  /** Returns a new <audio> element (a media element can only be wired up once). */
  async function useFile(file) {
    stop();
    await ctx.resume();
    const url = URL.createObjectURL(file);
    const element = new Audio(url);
    element.controls = true;
    const source = ctx.createMediaElementSource(element);
    source.connect(capture);
    source.connect(ctx.destination);
    teardown = () => {
      element.pause();
      source.disconnect();
      URL.revokeObjectURL(url);
      element.remove();
    };
    await element.play();
    return element;
  }

  return { sampleRate: ctx.sampleRate, useMicrophone, useFile, stop };
}

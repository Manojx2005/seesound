// Decode an audio file to mono at a chosen sample rate (browser only: uses Web Audio).

/** Returns { samples: Float32Array (mono), sampleRate, seconds }. */
export async function decodeFile(file, targetRate) {
  const bytes = await file.arrayBuffer();
  const probe = new OfflineAudioContext(1, 1, targetRate);
  const decoded = await probe.decodeAudioData(bytes);
  const frames = Math.ceil(decoded.duration * targetRate);
  const offline = new OfflineAudioContext(1, frames, targetRate); // mixes to mono and resamples
  const source = offline.createBufferSource();
  source.buffer = decoded;
  source.connect(offline.destination);
  source.start();
  const rendered = await offline.startRendering();
  return { samples: rendered.getChannelData(0), sampleRate: targetRate, seconds: decoded.duration };
}

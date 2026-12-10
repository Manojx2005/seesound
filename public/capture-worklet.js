// Runs on the audio thread: copies every input channel and posts them to the
// main thread in fixed blocks (posting every 128-sample render quantum is too
// chatty). Mixing to mono happens on the main thread (src/audio/loudness.js),
// where it is unit-tested.
const BLOCK_SIZE = 2048;

class CaptureProcessor extends AudioWorkletProcessor {
  constructor() {
    super();
    this.blocks = [];
    this.filled = 0;
  }

  process(inputs) {
    const channels = inputs[0];
    if (!channels || channels.length === 0) return true;
    if (this.blocks.length !== channels.length) {
      this.blocks = channels.map(() => new Float32Array(BLOCK_SIZE));
      this.filled = 0;
    }
    const frames = channels[0].length;
    for (let i = 0; i < frames; i += 1) {
      for (let c = 0; c < channels.length; c += 1) this.blocks[c][this.filled] = channels[c][i];
      this.filled += 1;
      if (this.filled === BLOCK_SIZE) {
        this.port.postMessage({ channels: this.blocks.map((block) => block.slice()), endFrame: currentFrame + i + 1 });
        this.filled = 0;
      }
    }
    return true;
  }
}

registerProcessor('capture-processor', CaptureProcessor);

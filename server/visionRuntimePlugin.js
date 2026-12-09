// Vite plugin: a second copy of transformers.js for the vision worker, wired to
// ONNX Runtime's "all" build instead of its "webgpu" build.
//
// Why: in the browser, transformers.js loads onnxruntime-web/webgpu, whose CPU
// kernels leave out 64-bit floats. OWL-ViT's exported graph casts its scores to
// double (/class_head/Cast, to=11), so the model fails to load there with
// "Could not find an implementation for Cast(13)". The "all" build has those
// kernels (and WebGPU too). Only the vision worker imports VISION_TRANSFORMERS,
// so the audio models keep the build they were tested with.
export const VISION_TRANSFORMERS = 'virtual:transformers-ort-all';
const QUERY = '?ort-all';

export function visionRuntimePlugin() {
  return {
    name: 'seesound:vision-runtime',
    enforce: 'pre',
    async resolveId(source, importer, options) {
      if (source === VISION_TRANSFORMERS) {
        const resolved = await this.resolve('@huggingface/transformers', importer, { ...options, skipSelf: true });
        if (!resolved) throw new Error('could not resolve @huggingface/transformers for the vision worker');
        return `${resolved.id}${QUERY}`;
      }
      if (source === 'onnxruntime-web/webgpu' && importer?.endsWith(QUERY)) {
        return this.resolve('onnxruntime-web/all', importer, { ...options, skipSelf: true });
      }
      return null;
    },
  };
}

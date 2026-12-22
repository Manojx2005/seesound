// Works out a file's chord chart off the main thread (a few seconds for a whole song).
import { loudnessCurve } from '../poster/posterSong.js';
import { analyseChart } from './chart.js';

self.onmessage = ({ data: { id, samples, sampleRate } }) => {
  try {
    self.postMessage({ id, chart: { ...analyseChart(samples, sampleRate), loudness: loudnessCurve(samples) } });
  } catch (error) {
    self.postMessage({ id, error: error?.message ?? String(error) });
  }
};

// A made-up 1000×500 stage: guitarist (left), drummer behind a kit (centre),
// bassist (right), and a mic stand in front of the guitarist. Boxes are 0–1.
export const SIZE = Object.freeze({ width: 1000, height: 500 });

export const BAND_IMAGE = Object.freeze({
  file: 'synthetic/band.jpg',
  performers: [
    { box: [0.05, 0.2, 0.2, 0.75], instrument: 'Electric guitar', instrumentBox: [0.04, 0.5, 0.24, 0.18], position: 'left' },
    { box: [0.42, 0.25, 0.16, 0.45], instrument: 'Drum kit', instrumentBox: [0.36, 0.45, 0.28, 0.45], position: 'center' },
    { box: [0.75, 0.2, 0.2, 0.75], instrument: 'Bass guitar', instrumentBox: [0.72, 0.5, 0.26, 0.16], position: 'right' },
  ],
  looseInstruments: [{ instrument: 'Microphone', box: [0.12, 0.25, 0.04, 0.2] }],
});

/** Pixel-box raw detection, like the detector returns. */
export const rawDet = (label, score, [x, y, w, h], { width, height } = SIZE) => ({
  label, score, box: { xmin: x * width, ymin: y * height, xmax: (x + w) * width, ymax: (y + h) * height },
});

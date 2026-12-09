import { AST_HEADS } from './extractors/semantic.js';
import { DESCRIPTOR_PROMPTS } from './extractors/descriptorPrompts.js';
import verification from './verification.json' with { type: 'json' };
import noteVerification from './notes/verification.json' with { type: 'json' };
import harmonyVerification from './harmony/verification.json' with { type: 'json' };
import rhythmVerification from './verificationRhythm.json' with { type: 'json' };

const timbre = ['Reuter et al. 2025', 'Ward et al. 2006'];
const level = ['Motoki, Marks & Velasco 2023'];
const rhythm = ['Palmer et al. 2013', 'Chromesthesia research §2 (movement)'];
const pitch = ['Itoh et al. 2017'];
const tonality = ['Curwen 2022', 'Ward et al. 2006'];

function parameter(id, group, label, explain, unit, range, method, options = {}) {
  const { kind = 'scalar', scale = 'linear', rate = 'hop', source = 'dsp', inducer = group, section = group,
    visual = [], research = [], plot = 'normalised', priority = 'P0' } = options;
  const tests = rhythmVerification[id] ?? harmonyVerification[id] ?? noteVerification[id] ?? verification[id];
  return Object.freeze({
    id, group, section, label, explain, unit, kind, range: Object.freeze(range), scale, rate, source,
    inducer: Object.freeze([inducer]), visual: Object.freeze(visual), priority, method, plot,
    verification: Object.freeze({ status: tests?.status ?? 'unverified', checks: Object.freeze(tests?.checks ?? []) }),
    research: Object.freeze(research),
  });
}

const harmonic = { rate: '0.5s', source: 'dsp', research: tonality, inducer: 'tonality', visual: ['hue'] };
const loud = { research: level, inducer: 'level', visual: ['lightness', 'size'] };
const tone = { research: timbre, visual: ['saturation', 'shape'] };
const motion = { research: rhythm, inducer: 'motion', visual: ['motion'] };
const pitchOptions = { research: pitch, inducer: 'pitch', visual: ['hue'] };

export const PARAMETERS = Object.freeze([
  parameter('level.rms', 'level', 'Signal level', 'Average strength of the digital audio signal.', 'dBFS', [-80, 0],
    'Root mean square of the mono samples, including any DC offset.', loud),
  parameter('rhythm.beat', 'rhythm', 'Beat', 'Where the regular pulse lands in this source.', 's', null,
    'Tempo and phase from spectral flux, with lookahead.', { ...motion, kind: 'category', rate: 'beat', source: 'tracker', plot: 'confidence' }),
  parameter('rhythm.tempo', 'rhythm', 'Tempo', 'Estimated speed of the pulse.', 'BPM', [60, 180],
    'Autocorrelation and onset coverage on each metrical level. The display shows plausible half- and double-time alternatives.',
    { ...motion, rate: '0.5s', source: 'tracker' }),
  parameter('harmony.chord', 'harmony', 'Chord', 'The chord that best fits the current notes, including extensions and the note in the bass.', '', null,
    'Tuning-corrected chroma and bass evidence, matched to triads, sevenths, suspended and power chords with a one-second Viterbi window.',
    { ...harmonic, kind: 'category', plot: 'confidence' }),
  parameter('harmony.key', 'harmony', 'Key', 'The tonal centre the music seems to settle around.', '', null,
    'Major and minor key-profile correlation on accumulated tuning-corrected chroma.', { ...harmonic, kind: 'category', plot: 'confidence' }),
  parameter('pitch.classes[12]', 'pitch', 'Pitch classes', 'How strongly each of the twelve notes sounds, across all octaves.', '', [0, 1],
    'Energy of interpolated FFT peaks assigned to the nearest tuning-corrected pitch class.', { ...pitchOptions, kind: 'vector' }),
  parameter('style.genre', 'style', 'Genre', 'The music style that the quick model hears most strongly.', '', null,
    'AudioSet genre scores with the existing music and genre thresholds.', {
      source: 'ast', rate: 'model', kind: 'category', plot: 'confidence', research: ['Curwen 2018'], visual: ['hue'],
    }),
  parameter('level.loudnessMomentary', 'level', 'Momentary loudness', 'Perceived loudness over the last 0.4 seconds, relative to the digital input.', 'LUFS', [-75, 0],
    'BS.1770-4 K-weighted mono power, updated every 100 ms.', loud),
  parameter('level.loudnessShortTerm', 'level', 'Short-term loudness', 'Perceived loudness over the last three seconds, relative to the digital input.', 'LUFS', [-75, 0],
    'BS.1770-4 K-weighted mono power, updated every 100 ms.', loud),
  parameter('level.accent', 'level', 'Loudness accent', 'A sudden rise of about 6 dB or more.', 'dB', [0, 30],
    'Peak detection on the incoming K-weighted power that contributes to momentary loudness. Compared with the preceding 20 ms.', loud),
  parameter('timbre.spectralCentroid', 'timbre', 'Spectral brightness', 'Where the centre of the sound’s frequencies sits. Higher values sound brighter.', 'Hz', [50, 10000],
    'Magnitude-weighted frequency from the native-rate 2048-sample Hann FFT, excluding bins below 20 Hz.', { ...tone, scale: 'log' }),
  parameter('timbre.harmonicity', 'timbre', 'Harmonicity', 'How much of the sound repeats with a clear pitch. Higher values indicate a more tonal sound.', 'dB HNR', [-5, 30],
    'Harmonics-to-noise ratio from a normalised autocorrelation peak, with spectral energy near multiples of the fundamental.', tone),
  parameter('timbre.percussiveLoudness', 'timbre', 'Percussive loudness', 'How loud the drum-like part is compared with the whole sound. Values nearer zero mean more percussion.', 'LU relative', [-60, 0],
    'Time and frequency median HPSS with soft masks and K-weighted power. About 100 ms of lookahead.', { ...tone, rate: '0.5s' }),
  parameter('timbre.richness', 'timbre', 'Overtone richness', 'How many harmonics are audible and how their strength is distributed.', 'harmonics', [1, 20],
    'Count within 40 dB of the strongest detected harmonic. Tristimulus groups are fundamental, harmonics 2–4, and harmonics 5+.', tone),
  parameter('rhythm.onsetRate', 'rhythm', 'Onset rate', 'How often a new sound starts or a hit arrives.', 'events/s', [0, 12],
    'Adaptive positive spectral-flux peaks counted over two seconds.', { ...motion, rate: '0.5s' }),
  parameter('rhythm.pulseClarity', 'rhythm', 'Pulse clarity', 'How clearly sound onsets line up with a regular pulse.', '', [0, 1],
    'Normalised autocorrelation strength at the chosen tempo, downweighted when predicted beats lack onsets.',
    { ...motion, rate: '0.5s', source: 'tracker', priority: 'P1' }),
  parameter('rhythm.beatStrength', 'rhythm', 'Beat strength', 'How hard the most recent measured beat hits.', '', [0, 1],
    'Short-window signal energy near the beat, relative to the strongest recent hit. Updates just after each predicted beat.',
    { ...motion, rate: 'beat', source: 'tracker', priority: 'P1' }),
  parameter('rhythm.syncopation', 'rhythm', 'Syncopation', 'How much onset energy lands between beats.', '', [0, 1],
    'The fraction of onset energy outside the chosen beat grid.',
    { ...motion, rate: '0.5s', source: 'tracker', priority: 'P1' }),
  parameter('tuning.offsetCents', 'pitch', 'Tuning offset', 'How far the pitches sit above or below the nearest notes with A set to 440 Hz.', 'cents', [-50, 50],
    'Circular mean of confident spectral peaks over up to 24 seconds, with 1 cent hysteresis.', { ...pitchOptions, rate: '0.5s' }),
  parameter('notes.events', 'notes', 'Note events', 'Which notes are sounding or just ended, and when they started.', 'notes', null,
    'Basic Pitch with overlapping windows, tuning correction and hysteresis. Spectral estimates are used if the model is unavailable.',
    { ...pitchOptions, source: 'notes', rate: 'model', kind: 'events', plot: 'confidence' }),
  parameter('notes.name', 'notes', 'Note names', 'The names of the sounding notes, spelled for the key.', '', null,
    'Line of fifths with melodic direction for ties. Without a clear key, names use sharps and have lower spelling confidence.',
    { ...pitchOptions, source: 'notes', rate: 'model', kind: 'category', plot: 'confidence' }),
  parameter('pitch.height', 'pitch', 'Pitch height', 'How high or low the pitches sit across octaves.', 'MIDI', [21, 108],
    'Loudness-weighted average of active notes. A lower-confidence spectral pitch estimate fills in while notes are unavailable.',
    { ...pitchOptions, source: 'notes', rate: '0.5s', visual: ['lightness', 'height', 'size'] }),
  parameter('pitch.bass', 'pitch', 'Bass pitch', 'The lowest salient note, which can be different from the chord root.', 'MIDI', [21, 67],
    'Lowest tuning-corrected fundamental from the longer spectral window, using separate 55–250 Hz bass chroma.',
    { ...pitchOptions, priority: 'P1', rate: '0.5s', visual: ['hue', 'height'] }),
  parameter('harmony.keyClarity', 'harmony', 'Key clarity', 'How clearly one key stands out from the alternatives.', '', [0, 1],
    'Combines the winning key correlation and its lead over the next candidate.', harmonic),
  parameter('harmony.mode', 'harmony', 'Major–minor balance', 'Negative values favour minor, and positive values favour major.', '', [-1, 1],
    'Difference between the strongest major and minor key-profile correlations.',
    { ...harmonic, research: ['Palmer et al. 2013'], visual: ['lightness', 'saturation'] }),
  parameter('harmony.intervals', 'harmony', 'Intervals', 'The distances between pairs of notes sounding together.', '', null,
    'Velocity-weighted pitch-class intervals from the active notes, with spectral pitches while note events are unavailable.',
    { ...harmonic, priority: 'P1', kind: 'category', plot: 'confidence' }),
  parameter('harmony.consonance', 'harmony', 'Consonance', 'How smooth or rough nearby frequencies sound together.', '', [0, 1],
    'Inverse sensory roughness from the Sethares / Plomp–Levelt curve, weighted by the softer spectral partial.',
    { ...harmonic, priority: 'P1', research: ['Sethares 1993', 'Ward et al. 2006'], visual: ['texture'] }),
  parameter('harmony.tension', 'harmony', 'Tonal tension', 'How far the current chord feels from the home key.', '', [0, 1],
    'Chord distance in Tonal Interval Space from a tonic-centred key vector, with a penalty for notes outside the key.',
    { ...harmonic, priority: 'P1', research: ['Bernardes et al. 2016'], visual: ['intensity'] }),
  parameter('harmony.changeRate', 'harmony', 'Chord change rate', 'How often the harmony changes over the last eight seconds.', 'changes/s', [0, 5],
    'Counts changes of root or quality. Bass inversions alone keep the same chord.',
    { ...harmonic, priority: 'P1', visual: ['motion'] }),
  parameter('affect.valence', 'emotion', 'Emotional valence', 'Negative to positive emotional feel of the music.', '', [-1, 1],
    'Linear regressor on CLAP audio embeddings when loaded, with a low-confidence estimate from mood, mode and loudness.', {
      source: 'affect-head', rate: 'model', section: 'emotion', inducer: 'emotion', priority: 'P1',
      visual: ['hue', 'lightness'], research: ['Palmer et al. 2013', 'Whiteford et al. 2018'],
    }),
  parameter('affect.arousal', 'emotion', 'Emotional arousal', 'Calm and still to energetic and intense emotional energy.', '', [-1, 1],
    'Linear regressor on CLAP audio embeddings when loaded, with a low-confidence estimate from loudness, onset rate, tempo and mood.', {
      source: 'affect-head', rate: 'model', section: 'emotion', inducer: 'emotion', priority: 'P1',
      visual: ['saturation', 'motion', 'size'], research: ['Palmer et al. 2013', 'Whiteford et al. 2018'],
    }),
  ...DESCRIPTOR_PROMPTS.map(({ id, label, text }) => parameter('descriptor.' + id, 'emotion', label,
    'How strongly the music matches the quality "' + label.toLowerCase() + '".', '', [-1, 1],
    'Cosine similarity between the CLAP audio embedding and the text prompt "' + text + '".', {
      source: 'clap', rate: 'model', section: 'emotion', inducer: 'emotion', priority: 'P1',
      visual: ['hue', 'saturation', 'texture'], research: ['Palmer et al. 2013', 'Whiteford et al. 2018'],
    })),
  ...AST_HEADS.map(({ id, group, label, labels }) => {
    const mood = group === 'mood';
    const category = mood ? 'emotion' : group === 'instrument' ? 'timbre' : 'context';
    return parameter(id, category, label,
      mood ? 'How strongly the audio resembles this musical mood.' : 'How strongly the model hears this sound.',
      'probability', [0, 1], 'Independent AudioSet sigmoid score for ' + labels.join(', ') + '.', {
        source: 'ast', rate: 'model', section: mood ? 'emotion' : group, inducer: mood ? 'emotion' : 'timbre',
        visual: mood ? ['lightness', 'saturation'] : ['shape', 'saturation'],
        research: mood ? ['Palmer et al. 2013', 'Whiteford et al. 2018'] : timbre,
      });
  }),
]);

const byId = new Map(PARAMETERS.map((description) => [description.id, description]));
export const parameterById = (id) => byId.get(id);

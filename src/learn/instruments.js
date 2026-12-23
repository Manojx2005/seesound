// The instruments that have a drawing: how their strings are tuned and where fingers go. Pure data, no React.
const FIFTHS_FINGERS = Object.freeze({ 1: 1, 2: 1, 3: 2, 4: 2, 5: 3, 6: 3, 7: 4 }); // semitones above the open string → finger, in first position

/**
 * tuning: open strings as MIDI notes, in the order they are drawn, left to right. last: the highest fret or semitone. span: rows a
 * drawing shows. plays: 'chords' (strummed or struck together) or 'line' (one note after another). names: the open strings'
 * letters, written under the drawing. clef: what its music is written in. Bowed instruments have no frets, so a finger lies on a line: fingers says which one.
 */
export const STRINGED = Object.freeze({
  guitar: { tuning: [40, 45, 50, 55, 59, 64], last: 19, span: 4, plays: 'chords', sound: 'plucked' },
  bass: { tuning: [28, 33, 38, 43], last: 20, span: 4, plays: 'line', sound: 'plucked', names: 'EADG', clef: 'F', isPart: /bass guitar|electric bass|ベース/i },
  ukulele: { tuning: [67, 60, 64, 69], last: 15, span: 4, plays: 'chords', sound: 'plucked', names: 'GCEA', clef: 'G', isPart: /ukulele|ウクレレ/i },
  violin: { tuning: [55, 62, 69, 76], last: 24, span: 7, plays: 'line', sound: 'bowed', names: 'GDAE', clef: 'G', fingers: FIFTHS_FINGERS, isPart: /violin|fiddle|バイオリン|ヴァイオリン/i },
  viola: { tuning: [48, 55, 62, 69], last: 24, span: 7, plays: 'line', sound: 'bowed', names: 'CGDA', clef: 'C', fingers: FIFTHS_FINGERS, isPart: /viola|ビオラ|ヴィオラ/i },
  cello: { tuning: [36, 43, 50, 57], last: 24, span: 6, plays: 'line', sound: 'bowed', names: 'CGDA', clef: 'F', fingers: { 1: 1, 2: 1, 3: 2, 4: 3, 5: 4, 6: 4 }, isPart: /cello|チェロ/i },
  doubleBass: { tuning: [28, 33, 38, 43], last: 24, span: 5, plays: 'line', sound: 'bowed', names: 'EADG', clef: 'F', fingers: { 1: 1, 2: 1, 3: 2, 4: 4 }, isPart: /contrabass|double ?bass|コントラバス/i },
});

export const INSTRUMENTS = Object.freeze([...Object.keys(STRINGED), 'piano']);

/** Whether an instrument plays one note after another, so a chord is not strummed on it. */
export const playsLine = (instrument) => STRINGED[instrument]?.plays === 'line';
export const isBowed = (instrument) => Boolean(STRINGED[instrument]?.fingers);
/** Which of the app's sounds an instrument has in an example. */
export const soundFor = (instrument) => STRINGED[instrument]?.sound ?? 'piano';

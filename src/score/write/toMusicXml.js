// A sheet written here as a MusicXML file, which MuseScore and other music programs open.
import { CLEF_LINES, letterAt, piecesOf } from './draft.js';

const DIVISIONS = 8; // of a beat: the shortest dotted note is a whole number
const TYPES = [[4, 'whole'], [2, 'half'], [1, 'quarter'], [0.5, 'eighth'], [0.25, '16th'], [0.125, '32nd']];
const escape = (text) => text.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]).replace(/[^\P{Cc}\t\n]/gu, '');

function lengthXml(beats) {
  const [size, name] = TYPES.find(([value]) => value <= beats);
  return `<type>${name}</type>${beats > size ? '<dot/>' : ''}`;
}

function pieceXml({ beats, notes, isEnd, isStart }) {
  const duration = `<duration>${beats * DIVISIONS}</duration>`;
  if (!notes.length) return `<note><rest/>${duration}<voice>1</voice>${lengthXml(beats)}</note>`;
  const ties = [isEnd && 'stop', isStart && 'start'].filter(Boolean);
  return notes.map(({ diatonic, alter }, i) => `<note>${i ? '<chord/>' : ''}<pitch><step>${letterAt(diatonic)}</step>${alter ? `<alter>${alter}</alter>` : ''}<octave>${Math.floor(diatonic / 7)}</octave></pitch>${duration}`
    + ties.map((type) => `<tie type="${type}"/>`).join('') + `<voice>1</voice>${lengthXml(beats)}`
    + (ties.length ? `<notations>${ties.map((type) => `<tied type="${type}"/>`).join('')}</notations>` : '') + '</note>').join('');
}

export function toMusicXml(draft) {
  const { title, beatsPerBar, clef } = draft;
  const pieces = piecesOf(draft);
  const bars = Array.from({ length: (pieces.at(-1)?.bar ?? 0) + 1 }, (_, bar) => pieces.filter((piece) => piece.bar === bar).map(pieceXml).join(''));
  const attributes = `<attributes><divisions>${DIVISIONS}</divisions><key><fifths>0</fifths></key><time><beats>${beatsPerBar}</beats><beat-type>4</beat-type></time><clef><sign>${clef}</sign><line>${CLEF_LINES[clef]}</line></clef></attributes>`;
  return `<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE score-partwise PUBLIC "-//Recordare//DTD MusicXML 4.0 Partwise//EN" "http://www.musicxml.org/dtds/partwise.dtd">
<score-partwise version="4.0"><work><work-title>${escape(title)}</work-title></work><part-list><score-part id="P1"><part-name></part-name></score-part></part-list><part id="P1">
${bars.map((xml, i) => `<measure number="${i + 1}">${i ? '' : attributes}${xml}</measure>`).join('\n')}
</part></score-partwise>
`;
}

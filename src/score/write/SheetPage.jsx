import { memo, useEffect, useMemo, useRef, useState } from 'react';
import { usePalette } from '../../hooks/usePalette.js';
import { t } from '../../ui/i18n/index.js';
import { Clef, NoteHead, Rest, Stem } from '../noteShapes.jsx';
import { SPACE, stemsOf } from '../staffLayout.js';
import { layoutPage, markOf, pressed } from './pageLayout.js';

const LINES = [0, 1, 2, 3, 4];
const FIRST_WIDTH = 346;
const WIDE = 900; // from this width on the music is drawn larger
const LARGE = 1.3;

function useWidth() {
  const ref = useRef(null);
  const [width, setWidth] = useState(FIRST_WIDTH);
  useEffect(() => {
    if (!globalThis.ResizeObserver) return undefined;
    const observer = new ResizeObserver(([entry]) => setWidth(Math.max(240, Math.round(entry.contentRect.width))));
    observer.observe(ref.current);
    return () => observer.disconnect();
  }, []);
  return [ref, width];
}

/** A tie from one piece to the next, or to the edge of the line. */
function Tie({ from, to, y, isUnder }) {
  const by = isUnder ? 9 : -9;
  return <path className="staff-tie" d={`M${from + 6} ${y + by}Q${(from + to) / 2} ${y + 2.2 * by} ${to - 6} ${y + by}`} />;
}

const Line = memo(function Line({ line, clef, beatsPerBar, isFirst, width, scale, mark, onPress }) {
  usePalette();
  const staves = [{ index: 0, y: 0, sign: clef, base: clef === 'G' ? 30 : 18 }];
  const { pieces, bars, top, height } = line;
  return (
    <svg className="write-line" viewBox={`0 ${top} ${width} ${height}`} style={{ height: height * scale }} aria-hidden="true"
      onClick={(event) => onPress(line, (event.clientX - event.currentTarget.getBoundingClientRect().left) / scale)}>
      <rect className="write-hit" x="0" y={top} width={width} height={height} />
      {mark !== null && <rect className="write-mark" x={mark - 15} y="-62" width="30" height="84" rx="10" />}
      {LINES.map((i) => <path key={i} className="staff-line" d={`M0 ${-i * SPACE}H${width}`} />)}
      <Clef staff={staves[0]} />
      {isFirst ? [[beatsPerBar, -21.5], [4, -1.5]].map(([number, y]) => <text key={y} className="write-metre" x="52" y={y} textAnchor="middle">{number}</text>)
        : <text className="write-bar" x="2" y="-52">{line.bar + 1}</text>}
      {bars.map((x) => <path key={x} className="staff-line" d={`M${Math.min(x, width - 0.5)} ${-4 * SPACE}V0`} />)}
      {pieces.map((piece, i) => {
        const stems = stemsOf(piece, staves);
        const isUp = stems.length ? stems[0].to < stems[0].from : true;
        return (
          <g key={piece.item + ':' + piece.bar + ':' + piece.at}>
            {!piece.notes.length && <Rest x={piece.x} beats={piece.beats} />}
            {stems.map((stem) => <Stem key={stem.x} stem={stem} />)}
            {piece.notes.map((note) => <NoteHead key={note.midi} x={piece.x} note={piece.isEnd ? { ...note, alter: 0 } : note} />)}
            {piece.isStart && piece.notes.map((note) => <Tie key={note.midi} from={piece.x} to={pieces[i + 1]?.x ?? width + 8} y={note.y} isUnder={isUp} />)}
            {piece.isEnd && i === 0 && piece.notes.map((note) => <Tie key={note.midi} from={piece.x - 26} to={piece.x} y={note.y} isUnder={isUp} />)}
          </g>
        );
      })}
    </svg>
  );
});

/** The sheet being written, line under line. at, isOn: the note that is chosen, or the place of the next one. */
export function SheetPage({ draft, at, isOn, onPress }) {
  const [ref, width] = useWidth();
  const scale = width >= WIDE ? LARGE : 1;
  const units = width / scale;
  const lines = useMemo(() => layoutPage(draft, units), [draft, units]);
  const mark = markOf(lines, { at, isOn });
  const count = draft.items.length;
  const press = useMemo(() => (line, x) => onPress(pressed(line, x, count)), [onPress, count]);
  useEffect(() => { // the line being written stays in view (Safari's scrollIntoView stops short on an svg)
    const page = ref.current;
    const line = page.children[mark.line].getBoundingClientRect();
    const view = page.getBoundingClientRect();
    if (line.bottom > view.bottom) page.scrollTop += line.bottom - view.bottom;
    else if (line.top < view.top) page.scrollTop -= view.top - line.top;
  }, [ref, mark.line, lines, units]);
  return (
    <div className="write-page" role="img" aria-label={t('score.staff')} ref={ref}>
      {lines.map((line, i) => <Line key={i} line={line} clef={draft.clef} beatsPerBar={draft.beatsPerBar} isFirst={i === 0} width={units} scale={scale} mark={i === mark.line ? mark.x : null} onPress={press} />)}
    </div>
  );
}

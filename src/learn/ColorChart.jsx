import { harmonyColor } from '../harmony/colors.js';
import { PITCH_NAMES } from '../harmony/chroma.js';
import { setChordColor } from '../harmony/palette.js';
import { CIRCLE_OF_FIFTHS, chordId, diatonicChords, shortName } from '../harmony/theory.js';
import { usePalette } from '../hooks/usePalette.js';
import { t, useLang } from '../ui/i18n/index.js';
import { keyLabel } from '../ui/i18n/terms.js';

const QUALITIES = ['major', 'minor'];

function Cell({ root, quality, numeral, isCurrent }) {
  const chord = { root, quality };
  const color = harmonyColor(root, quality);
  return (
    <td className={`chart-cell${numeral ? ' in-key' : ''}${isCurrent ? ' is-current' : ''}`}>
      <span className="chart-swatch" style={{ '--c': color }} aria-hidden="true" />
      <span className="chart-name">{shortName(chord)}</span>
      <span className="chart-numeral">{numeral ?? ''}</span>
      <input type="color" value={color} aria-label={t('colours.ofChord', { chord: shortName(chord) })} onChange={(event) => setChordColor(root, quality, event.target.value)} />
    </td>
  );
}

/**
 * Which colour means which chord: all 24 major and minor chords, roots round the circle of fifths.
 * A press on one opens the colour picker. The current key's chords carry their numeral; the chord playing now is ringed.
 */
export function ColorChart({ musicalKey = null, current = null, showTitle = true }) {
  useLang();
  usePalette();
  const inKey = new Map(diatonicChords(musicalKey).map((chord) => [chordId(chord), chord.numeral]));
  const currentId = current ? chordId(current) : null;
  return (
    <section className="color-chart" {...(showTitle ? { "aria-labelledby": "color-chart-title" } : { "aria-label": t("chart.title") })}>
      {showTitle && <h2 className="list-title" id="color-chart-title">{t('chart.title')}</h2>}
      <p className="chart-note">{t('chart.note')}</p>
      <p className="chart-key">{musicalKey ? t('chart.inKey', { key: keyLabel(musicalKey.label) }) : t('chart.noKey')}</p>
      <table className={`chart-table${musicalKey ? ' has-key' : ''}`}>
        <thead>
          <tr>
            <th scope="col">{t('chart.root')}</th>
            <th scope="col">{t('chart.major')}</th>
            <th scope="col">{t('chart.minor')}</th>
          </tr>
        </thead>
        <tbody>
          {CIRCLE_OF_FIFTHS.map((root) => (
            <tr key={root}>
              <th scope="row">{PITCH_NAMES[root]}</th>
              {QUALITIES.map((quality) => {
                const id = chordId({ root, quality });
                return <Cell key={quality} root={root} quality={quality} numeral={inKey.get(id)} isCurrent={id === currentId} />;
              })}
            </tr>
          ))}
        </tbody>
      </table>
    </section>
  );
}

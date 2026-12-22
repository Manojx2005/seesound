import { useEffect, useState } from 'react';
import { chordStyle } from '../harmony/ink.js';
import { harmonyColor } from '../harmony/colors.js';
import { shortName } from '../harmony/theory.js';
import { Icon } from '../ui/icons.jsx';
import { t } from '../ui/i18n/index.js';
import { keyLabel } from '../ui/i18n/terms.js';

const DOTS = [0, 1, 2, 3];

/** Longer chord names are set smaller, so they stay on one line; the line's height never changes. */
export function nameSize(name) {
  if (name.length <= 3) return 'large';
  return name.length <= 6 ? 'medium' : 'small';
}

async function toggleShowMode(element) {
  try {
    if (document.fullscreenElement) await document.exitFullscreen();
    else await element?.requestFullscreen();
  } catch {
    /* fullscreen can be refused (iframe, iOS Safari); the stage still works in the page */
  }
}

/** Four dots that step round with the beat. count: beats heard so far. */
export function BeatDots({ count }) {
  const current = count > 0 ? (count - 1) % DOTS.length : -1;
  return <span className="beat-dots" aria-hidden="true">{DOTS.map((i) => <i key={i} className={i === current ? 'is-on' : ''} />)}</span>;
}

const BLANK = '\u00a0'; // keeps the line's height; a dash this large would be a grey block

/** A chord's name in very large type, on one line of fixed height, or an empty line when name is null. */
export function BigChord({ name, className = '' }) {
  const text = name ?? BLANK;
  return <p className={`big-chord ${className}`} data-size={nameSize(text)}><span key={text}>{text}</span></p>;
}

/** A chord's name on a pill of its colour; the pill keeps its place while there is nothing to show. */
export function ChordChip({ chord, musicalKey = null }) {
  const color = chord ? harmonyColor(chord.root, chord.quality) : null;
  return (
    <span className={`chord-chip${chord ? '' : ' is-empty'}`} style={chordStyle(color)}>
      {chord ? shortName(chord, musicalKey ? { key: musicalKey } : null) : '–'}
    </span>
  );
}

function ShowModeButton() {
  const [isShowMode, setShowMode] = useState(false);
  useEffect(() => {
    const onChange = () => setShowMode(Boolean(document.fullscreenElement));
    document.addEventListener('fullscreenchange', onChange);
    return () => document.removeEventListener('fullscreenchange', onChange);
  }, []);
  const label = t(isShowMode ? 'stage.exitShow' : 'stage.show');
  return (
    <button type="button" className="icon-button show-mode-button" aria-pressed={isShowMode} aria-label={label} title={label}
      onClick={(event) => toggleShowMode(event.currentTarget.closest('[data-show-mode]'))}>
      <Icon name="full" />
    </button>
  );
}

/**
 * The Listen stage: the chord now, as large as the window allows, over the ribbons. Around it only its key, the beat
 * and the chord likely to come next. children: what the music is, in the corner.
 * poster: the song's poster, beside the full-screen button.
 */
export function LiveStage({ harmony, next = null, isListening, poster = null, children = null }) {
  const chord = isListening ? harmony.changes.at(-1) ?? null : null;
  const key = isListening ? harmony.key : null;
  return (
    <section className="live-stage" aria-label={t('stage.label')}>
      <div className="stage-chord">
        <p className="stage-key">{key?.label ? keyLabel(key.label) : ''}</p>
        <BigChord name={chord ? shortName(chord, key ? { key } : null) : null} />
        <div className="stage-facts">
          {isListening
            ? <><BeatDots count={harmony.count} /><span className="stage-next">{t('learn.next')}<ChordChip chord={next} musicalKey={key} /></span></>
            : t('stage.idle')}
        </div>
      </div>
      {children}
      <div className="stage-tools"><ShowModeButton />{poster}</div>
    </section>
  );
}

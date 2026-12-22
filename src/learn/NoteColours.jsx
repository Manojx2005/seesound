import { memo } from 'react';
import { t, useLang } from '../ui/i18n/index.js';
import { ColorChart } from './ColorChart.jsx';
import { NoteKeyboard } from './NoteKeyboard.jsx';

/** Which colour is which note, with every major and minor chord folded away below. */
export const NoteColours = memo(function NoteColours({ musicalKey, now }) {
  useLang();
  return (
    <section className="note-colours" aria-label={t('learn.noteColours')}>
      <NoteKeyboard chord={now} label={t('colours.title')} />
      <p>{t('learn.noteColoursNote')}</p>
      <details className="fold">
        <summary>{t('chart.title')}</summary>
        <ColorChart musicalKey={musicalKey} current={now} showTitle={false} />
      </details>
    </section>
  );
});

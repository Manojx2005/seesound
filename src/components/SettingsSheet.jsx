import { Sheet } from '../ui/Sheet.jsx';
import { t, useLang } from '../ui/i18n/index.js';
import { MicPicker } from './Controls.jsx';
import { BeatFlashSwitch } from './Harmony.jsx';
import { LangSwitch } from './nav/AppHeader.jsx';

/** How the listening is done, for people who want to know: the models, their speed, and that all of it stays here. */
function aboutText(model, display) {
  const parts = [t('foot.quick', { runtime: model.runtime })];
  if (display?.ms) parts.push(`${Math.round(display.ms)} ms`);
  if (display?.deepMs) parts.push(t('foot.deep', { ms: Math.round(display.deepMs) }));
  return parts.join(' · ');
}

/** Everything that is set once and then forgotten, away from the pages themselves. */
export function SettingsSheet({ model, display, inputs, inputId, onChooseInput, isFlashOn, onFlash, labHref, onClose }) {
  useLang();
  return (
    <Sheet title={t('nav.settings')} className="is-narrow" onClose={onClose}>
      <div className="settings">
        <div className="settings-row"><span>{t('lang.label')}</span><LangSwitch /></div>
        {inputs.length > 0 && <MicPicker inputs={inputs} inputId={inputId} onChooseInput={onChooseInput} />}
        <BeatFlashSwitch isOn={isFlashOn} onChange={onFlash} />
        <a className="settings-row" href={labHref}>{t('nav.lab')}</a>
        <details className="fold">
          <summary>{t('about.title')}</summary>
          <p>{t('foot.local')}</p>
          <p>{aboutText(model, display)}</p>
        </details>
      </div>
    </Sheet>
  );
}

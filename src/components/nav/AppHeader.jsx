import { useRef } from 'react';
import { usePalette } from '../../hooks/usePalette.js';
import { Icon } from '../../ui/icons.jsx';
import { LANGS, setLang, t, useLang } from '../../ui/i18n/index.js';

export const TABS = Object.freeze(['listen', 'details', 'learn', 'songs']);

/** Language switch: one button per language, the current one pressed. */
export function LangSwitch() {
  const lang = useLang();
  return (
    <div className="lang-switch" role="group" aria-label={t('lang.label')}>
      {Object.entries(LANGS).map(([id, name]) => (
        <button key={id} type="button" lang={id} aria-pressed={lang === id} onClick={() => setLang(id)}>{name}</button>
      ))}
    </div>
  );
}

/** One button that names the other language, in that language. */
export function LangButton() {
  const lang = useLang();
  const [id, name] = Object.entries(LANGS).find(([other]) => other !== lang);
  return <button type="button" className="lang-button" lang={id} onClick={() => setLang(id)}>{name}</button>;
}

/**
 * Tabs for the main views: across the top on a computer, along the bottom on a phone.
 * Arrow keys, Home and End move between tabs (WAI-ARIA tabs pattern). tabs: [{ id, label }]
 */
export function TabBar({ tabs, current, onChange }) {
  const refs = useRef({});
  const onKey = (event) => {
    const index = tabs.findIndex((tab) => tab.id === current);
    const moves = { ArrowRight: index + 1, ArrowLeft: index - 1, Home: 0, End: tabs.length - 1 };
    if (!(event.key in moves)) return;
    event.preventDefault();
    const next = tabs[(moves[event.key] + tabs.length) % tabs.length];
    onChange(next.id);
    refs.current[next.id]?.focus();
  };
  return (
    <nav className="tabs" aria-label={t('nav.label')}>
      <div role="tablist" onKeyDown={onKey}>
        {tabs.map((tab) => (
          <button key={tab.id} id={'tab-' + tab.id} type="button" role="tab" ref={(node) => { refs.current[tab.id] = node; }}
            aria-selected={tab.id === current} aria-controls={'view-' + tab.id} tabIndex={tab.id === current ? 0 : -1}
            onClick={() => onChange(tab.id)}>
            <span className="tab-icon"><Icon name={tab.id} /></span>{tab.label}
          </button>
        ))}
      </div>
    </nav>
  );
}

/** The same sections as plain links, for pages outside the app (the review lab). */
export function SectionLinks({ baseHref }) {
  useLang();
  return (
    <nav className="tabs" aria-label={t('nav.label')}>
      <div>
        {TABS.map((id) => <a key={id} href={`${baseHref}#${id}`}><span className="tab-icon"><Icon name={id} /></span>{t('nav.' + id)}</a>)}
      </div>
    </nav>
  );
}

const SLICE = 360 / 12;
const wheelOf = (palette) => `conic-gradient(${palette.slice(0, 12).map((color, i) => `${color} ${i * SLICE}deg ${(i + 1) * SLICE}deg`).join(', ')})`;

/** The name, and the way home: a link from pages outside the app (href), a button inside it (onHome). */
function Brand({ href, onHome }) {
  if (href) return <a className="brand" href={href} aria-label={t('lab.back')}>SeeSound</a>;
  return <button type="button" className="brand" aria-label={t('nav.home')} title={t('nav.home')} onClick={onHome}>SeeSound</button>;
}

/** Brand (onHome or brandHref), sections, AR camera, game, note colours (onColours), language and settings (onSettings). children: the section navigation. */
export function AppHeader({ arHref = null, gameHref = null, brandHref = null, onHome = null, onColours = null, onSettings = null, children }) {
  useLang();
  const palette = usePalette();
  return (
    <header className={onSettings ? 'top has-settings' : 'top'}>
      <Brand href={brandHref} onHome={onHome} />
      {children}
      <div className="top-tools">
        {arHref && <a className="top-link" href={arHref}><Icon name="camera" /><span>{t('nav.ar')}</span></a>}
        {gameHref && <a className="top-link" href={gameHref} title={t('nav.game')}><Icon name="game" /><span>{t('nav.game')}</span></a>}
        {onColours && <button type="button" className="icon-button" aria-label={t('colours.title')} title={t('colours.title')} onClick={onColours}><span className="colour-wheel" style={{ background: wheelOf(palette) }} /></button>}
        <LangButton />
        {onSettings && <button type="button" className="icon-button" aria-label={t('nav.settings')} title={t('nav.settings')} onClick={onSettings}><Icon name="settings" /></button>}
      </div>
    </header>
  );
}

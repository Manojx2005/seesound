import { useRef } from 'react';
import { LANGS, setLang, t, useLang } from '../../ui/i18n/index.js';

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

/**
 * Tabs for the main views. Arrow keys, Home and End move between tabs (WAI-ARIA tabs pattern).
 * tabs: [{ id, label, badge? }]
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
            {tab.label}
            {tab.badge && <span className="tab-badge">{tab.badge}</span>}
          </button>
        ))}
      </div>
    </nav>
  );
}

export function AppHeader({ tabs, current, onChange, labHref, arHref = null }) {
  useLang();
  return (
    <header className="top">
      <div className="brand-block">
        <div className="brand">SeeSound</div>
        <div className="phase">{t('app.tagline')}</div>
      </div>
      <TabBar tabs={tabs} current={current} onChange={onChange} />
      <div className="top-tools">
        {arHref && <a className="btn ghost small lab-link" href={arHref}>{t('nav.ar')} <span aria-hidden="true">↗</span></a>}
        <a className="btn ghost small lab-link" href={labHref}>{t('nav.lab')} <span aria-hidden="true">↗</span></a>
        <LangSwitch />
      </div>
    </header>
  );
}

import { LangSwitch } from '../components/nav/AppHeader.jsx';
import { t } from '../ui/i18n/index.js';
import { RIBBONS, TARGETS } from './screenFx.js';
import { SongPicker } from './SongPicker.jsx';

/**
 * Everything that isn't the camera, one tap away: what to listen to (microphone, a song, this computer's sound), where
 * the music comes from, effects on or off, beat flash, the
 * staff and chord cards, the garden, the audience line, the camera, the colour chart and the language.
 */
export function ArSettings({
  trackFaces, onFaces, target, isEffectOn, isFlashOn, showScore, wakeLockError, isFlipDisabled, canFullscreen = true,
  source = 'microphone', canComputer = false, onMicrophone, onSong, onComputer,
  ribbon = null, onRibbon, onGarden,
  onTarget, onEffectOn, onFlash, onScore, onAdjustLine, onFlip, onChart, onClose,
}) {
  return (
    <section className="ar-settings" aria-label={t('ar.settings')}>
      <div className="ar-settings-head">
        <h2 className="ar-settings-title">{t('ar.settings')}</h2>
        <button type="button" className="ar-pill" onClick={onClose}>{t('ar.close')}</button>
      </div>

      <div className="ar-settings-row ar-settings-sources">
        <span className="ar-settings-label">{t('ar.source.label')}</span>
        <div className="ar-segment" role="group" aria-label={t('ar.source.label')}>
          <button type="button" aria-pressed={source === 'microphone'} onClick={onMicrophone}>{t('ar.source.microphone')}</button>
          <SongPicker label={t('ar.source.song')} className={`ar-segment-file${source === 'song' ? ' is-on' : ''}`} onSong={onSong} />
          {canComputer && <button type="button" aria-pressed={source === 'computer'} onClick={onComputer}>{t('ar.source.computer')}</button>}
        </div>
      </div>

      {ribbon && <div className="ar-settings-row">
        <span className="ar-settings-label">{t('ar.fx.ribbonStyle')}</span>
        <div className="ar-segment is-tight" role="group" aria-label={t('ar.fx.ribbonStyle')}>
          {RIBBONS.map((id) => (
            <button key={id} type="button" aria-pressed={ribbon === id} onClick={() => onRibbon(id)}>{t(`ar.fx.${id}`)}</button>
          ))}
        </div>
      </div>}

      {ribbon && <div className="ar-settings-row">
        <span className="ar-settings-label">{t('ar.fx.target')}</span>
        <div className="ar-segment" role="group" aria-label={t('ar.fx.target')}>
          {TARGETS.map((id) => (
            <button key={id} type="button" aria-pressed={target === id} onClick={() => onTarget(id)}>{t(`ar.fx.${id}`)}</button>
          ))}
        </div>
      </div>}

      {ribbon && target === 'band' && (
        <label className="ar-settings-row ar-switch">
          <span className="ar-settings-label">{t('ar.faces')}</span>
          <input type="checkbox" checked={trackFaces} onChange={(event) => onFaces(event.target.checked)} />
        </label>
      )}
      <label className="ar-settings-row ar-switch">
        <span className="ar-settings-label">{t('ar.fx.label')}</span>
        <input type="checkbox" checked={isEffectOn} onChange={(event) => onEffectOn(event.target.checked)} />
      </label>
      <label className="ar-settings-row ar-switch">
        <span className="ar-settings-label">{t('ar.flash')}</span>
        <input type="checkbox" checked={isFlashOn} onChange={(event) => onFlash(event.target.checked)} />
      </label>
      <label className="ar-settings-row ar-switch">
        <span className="ar-settings-label">{t('ar.showScore')}</span>
        <input type="checkbox" checked={showScore} onChange={(event) => onScore(event.target.checked)} />
      </label>

      <div className="ar-settings-actions">
        {ribbon && target === 'band' && <button type="button" className="ar-pill" onClick={onAdjustLine}>{t('ar.fx.adjustLine')}</button>}
        <button type="button" className="ar-pill" onClick={onFlip} disabled={isFlipDisabled}>{t('ar.flip')}</button>
        {onGarden && <button type="button" className="ar-pill" onClick={onGarden}>{t('garden.title')}</button>}
        <button type="button" className="ar-pill" onClick={onChart}>{t('ar.colorChart')}</button>
      </div>

      <div className="ar-settings-foot">
        <LangSwitch />
        <a className="ar-settings-home" href={import.meta.env.BASE_URL}>{t('ar.home')}</a>
      </div>
      {!canFullscreen && <p className="ar-note">{t('ar.homeScreenHint')}</p>}
      {wakeLockError && <p className="ar-note">{t('ar.wakeLockFailed')}</p>}
    </section>
  );
}

import { CapoStepper } from '../learn/CapoStepper.jsx';
import { InstrumentSwitch } from '../learn/ChordDiagram.jsx';
import { Icon } from '../ui/icons.jsx';
import { Sheet } from '../ui/Sheet.jsx';
import { t } from '../ui/i18n/index.js';
import { easiestCapo } from './easiestCapo.js';
import { SPEEDS } from './example.js';
import { SOUNDS_AS } from './soundsAs.js';

export const partName = (part, index) => (part.isOnePlayer ? t('score.one') : part.name ?? t('score.partNumber', { number: index + 1 }));
const handName = (staff) => t({ null: 'score.hands', 0: 'score.right', 1: 'score.left' }[staff]);
const choiceName = ({ part, index, staff, isHand }) => (isHand ? `${partName(part, index)} · ${handName(staff)}` : partName(part, index));
const voiceName = ({ part, index, staff }) => (part.isOnePlayer ? t('score.one.tune') : staff === null ? partName(part, index) : handName(staff));

function SelectRow({ label, value, onChange, children }) {
  return (
    <label className="menu-row">
      <span>{label}</span>
      <select className="select" value={value} onChange={(event) => onChange(event.target.value)}>{children}</select>
    </label>
  );
}

function SwitchRow({ label, hint, isOn, onChange }) {
  return (
    <label className="menu-row switch-row">
      <span>{label}{hint && <small>{hint}</small>}</span>
      <input type="checkbox" role="switch" checked={isOn} onChange={(event) => onChange(event.target.checked)} />
    </label>
  );
}

function CapoRow({ practice }) {
  const easiest = easiestCapo(practice.writtenChords);
  return (
    <div className="menu-row">
      <span>{t('learn.capo')}</span>
      <div className="menu-capo">
        {practice.writtenChords.length > 0 && (
          <button type="button" className="pill is-quiet" disabled={easiest === practice.capo} onClick={() => practice.setCapo(easiest)}>{t(easiest ? 'score.capo.easiest' : 'score.capo.none', { fret: easiest })}</button>
        )}
        <CapoStepper capo={practice.capo} onChange={practice.setCapo} />
      </div>
    </div>
  );
}

/** Everything about practice that is not needed at every note. */
export function ScoreMenu({ practice, example, isEasy, onEasy, onGame, onChange, onOther, onClose }) {
  const { score, choices, choice, sound, instrument, isThrough } = practice;
  const leave = (action) => () => { onClose(); action(); };
  return (
    <Sheet title={t('score.menu.title')} className="is-narrow score-menu" onClose={onClose}>
      <div className="menu-row"><span>{t('learn.instrument')}{practice.isMoved && <small>{t('score.octaveMoved')}</small>}</span><InstrumentSwitch instrument={instrument} onChange={practice.chooseInstrument} /></div>
      {choices.length > 1 && (
        <SelectRow label={t('score.part')} value={choice.id} onChange={practice.choose}>
          {choices.map((item) => <option key={item.id} value={item.id}>{choiceName(item)}</option>)}
        </SelectRow>
      )}
      {sound && (
        <SelectRow label={t('score.sound')} value={sound} onChange={practice.chooseSound}>
          {SOUNDS_AS.map(({ id }) => <option key={id} value={id}>{t(`score.sound.${id}`)}</option>)}
        </SelectRow>
      )}
      {instrument === 'guitar' && <SwitchRow label={t('score.easy')} hint={t('score.easy.hint')} isOn={isEasy} onChange={onEasy} />}
      {practice.hasCapo && <CapoRow practice={practice} />}
      {!isThrough && <SwitchRow label={t(score.isSong ? 'score.song.loop' : 'score.loop')} isOn={practice.isLooping} onChange={practice.setLooping} />}
      <div className="menu-row is-tall">
        <span>{t('score.example.speed')}</span>
        <div className="segmented" role="radiogroup" aria-label={t('score.example.speed')}>
          {Object.keys(SPEEDS).map((id) => <button key={id} type="button" role="radio" aria-checked={example.speed === id} onClick={() => example.setSpeed(id)}>{t(`score.example.${id}`)}</button>)}
        </div>
      </div>
      {example.voices.length > 1 && (
        <div className="menu-row is-tall">
          <span>{t('score.example.voices')}<small>{t('score.example.voicesHint')}</small></span>
          <div className="menu-voices">
            {example.voices.map((voice) => (
              <button key={voice.id} type="button" className="pill is-quiet" aria-pressed={voice.isOn} onClick={() => example.toggleVoice(voice.id)}>{voiceName(voice)}</button>
            ))}
          </div>
        </div>
      )}
      {(score.isSong ? [['score.again', practice.follower.restart], ['score.song.back', onOther]]
        : [['score.game', onGame], ...(score.own ? [['write.changeThis', () => onChange(score.own)]] : []), ['score.again', practice.follower.restart], ['score.other', onOther], ['score.close', practice.close]]).map(([label, action]) => (
        <button key={label} type="button" className="row" onClick={leave(action)}><span>{t(label)}</span><Icon name="chevron" /></button>
      ))}
    </Sheet>
  );
}

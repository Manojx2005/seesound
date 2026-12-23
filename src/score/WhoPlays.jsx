import { Icon } from '../ui/icons.jsx';
import { Sheet } from '../ui/Sheet.jsx';
import { t } from '../ui/i18n/index.js';
import { partName } from './ScoreMenu.jsx';

/** Asked once, when a score for several instruments is opened: all of it for one player, or one of its parts. Closing it takes the first. */
export function WhoPlays({ practice }) {
  const { choices, choose, stopAsking } = practice;
  const [one, ...others] = choices;
  return (
    <Sheet title={t('score.who')} className="is-narrow score-who" onClose={stopAsking}>
      <button type="button" className="who-one" onClick={() => choose(one.id)}>{t('score.one')}<small>{t('score.one.hint')}</small></button>
      <div className="row-list">
        {others.filter(({ staff }) => staff === null).map(({ id, part, index }) => (
          <button key={id} type="button" className="row" onClick={() => choose(id)}><span>{partName(part, index)}</span><Icon name="chevron" /></button>
        ))}
      </div>
    </Sheet>
  );
}

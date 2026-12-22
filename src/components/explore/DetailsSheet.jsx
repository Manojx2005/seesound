import { Sheet } from '../../ui/Sheet.jsx';
import { t } from '../../ui/i18n/index.js';
import { FileAnalysis } from '../inspector/FileAnalysis.jsx';
import { SoundInspector } from '../inspector/SoundInspector.jsx';

/** Every reading, one group at a time, and the jobs that need a whole file. group: the one to open first, or null. */
export function DetailsSheet({ group, lens, stopLive, changes, music, instruments, fileAnalysis, player, hasFile, onClose }) {
  return (
    <Sheet title={t('explore.all')} className="is-wide" onClose={onClose}>
      <SoundInspector inline overview startReviewing={false} startGroup={group} changes={changes} music={music} instruments={instruments} lens={lens} stopLive={stopLive} />
      {hasFile && <FileAnalysis analysis={fileAnalysis} player={player} hasFile />}
    </Sheet>
  );
}

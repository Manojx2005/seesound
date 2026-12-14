import { harmonyColor } from '../harmony/colors.js';
import { chordRole, shortName } from '../harmony/theory.js';
import { t } from '../ui/i18n/index.js';
import { mixHex } from '../visual/stageLight.js';

// Card swatches use the chord colour softened like the beams' gels, so the HUD matches the light.
const softColor = (chord) => mixHex(harmonyColor(chord.root, chord.quality), '#ffffff', 0.15);

/** "vi · home (tonic)": a chord's place in the key, or nothing before a key is heard. */
const roleText = (chord, key) => {
  const role = chordRole(chord, key);
  return role ? `${role.numeral} · ${t(`learn.fn.${role.function}`)}` : '';
};

/** Now and Next, the two things a player needs at a glance. Fixed sizes, so nothing jumps. */
export function ChordCards({ now, next, musicalKey }) {
  const role = now ? roleText(now, musicalKey) : '';
  return (
    <section className="ar-cards" aria-label={t('ar.hud')}>
      <div className="ar-card">
        <span className="ar-swatch" style={{ '--c': now ? softColor(now) : 'transparent' }} aria-hidden="true" />
        <div className="ar-card-text">
          <p className="ar-card-label">{t('learn.now')}{role ? ` · ${role}` : ''}</p>
          <p className="ar-card-chord">{now ? shortName(now) : '—'}</p>
        </div>
      </div>
      <div className="ar-card is-next">
        <p className="ar-card-label">{t('learn.next')}</p>
        <p className="ar-card-chord">
          {next && <span className="ar-dot" style={{ '--c': softColor(next) }} aria-hidden="true" />}
          {next ? `${shortName(next)}?` : '—'}
        </p>
      </div>
    </section>
  );
}

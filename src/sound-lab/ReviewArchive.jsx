import { useMemo, useState } from 'react';
import { ROLES } from '../sound/review.js';
import { parameterById } from '../sound/registry.js';
import { addReviews, parseReview, reviewAgreement } from './reports.js';
import { t, useLang } from '../ui/i18n/index.js';
import { paramLabel } from '../ui/i18n/params.js';

const asPercent = (value) => value === null ? '—' : Math.round(value * 100) + '%';

export function ReviewArchive({ reviews, onImport }) {
  useLang();
  const [role, setRole] = useState('');
  const [message, setMessage] = useState('');
  const agreement = useMemo(() => reviewAgreement(reviews), [reviews]);
  const selected = role ? agreement.roles[role] : agreement;

  async function read(event) {
    const files = Array.from(event.currentTarget.files);
    event.currentTarget.value = '';
    if (!files.length) return;
    const settled = await Promise.allSettled(files.map(async (file) => parseReview(await file.text())));
    const accepted = settled.filter(({ status }) => status === 'fulfilled').map(({ value }) => value);
    onImport(accepted);
    const rejected = files.length - accepted.length;
    const unique = addReviews([], accepted).length;
    setMessage(rejected ? t('archive.partial', { count: unique, rejected }) : t('archive.read', { count: unique }));
  }

  return <section className="lab-card" aria-labelledby="lab-archive-heading">
    <h2 id="lab-archive-heading">{t('archive.title')}</h2>
    <div className="lab-actions">
      <label className="pill is-outline file">{t('archive.import')}
        <input aria-label={t('archive.import')} type="file" multiple accept=".json,application/json" onChange={read} />
      </label>
      {reviews.length > 0 && <label>{t('lens.role')} <select className="select" aria-label={t('archive.filter')} value={role}
        onChange={(event) => setRole(event.target.value)}>
        <option value="">{t('archive.allRoles')}</option>
        {Object.keys(agreement.roles).filter((option) => Object.hasOwn(ROLES, option))
          .map((option) => <option key={option} value={option}>{t('role.' + option)}</option>)}
      </select></label>}
    </div>
    {message && <p role="status" className="lab-inline-status">{message}</p>}
    {selected?.sessions > 0 && <>
      <p>{t('archive.agreement', { percent: asPercent(selected.agreement), count: selected.sessions })}</p>
      <div className="lab-table-wrap"><table>
        <thead><tr><th scope="col">{t('archive.parameter')}</th><th scope="col">{t('archive.agreementCol')}</th><th scope="col">{t('verdict.correct')}</th>
          <th scope="col">{t('verdict.wrong')}</th><th scope="col">{t('verdict.unsure')}</th></tr></thead>
        <tbody>{Object.entries(selected.parameters).map(([id, counts]) => <tr key={id}>
          <th scope="row">{paramLabel(parameterById(id), id)}</th><td>{asPercent(counts.agreement)}</td><td>{counts.correct}</td>
          <td>{counts.wrong}</td><td>{counts.unsure}</td>
        </tr>)}</tbody>
      </table></div>
    </>}
  </section>;
}

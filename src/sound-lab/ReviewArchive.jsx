import { useMemo, useState } from 'react';
import { ROLES } from '../sound/review.js';
import { parameterById } from '../sound/registry.js';
import { addReviews, parseReview, reviewAgreement } from './reports.js';

const asPercent = (value) => value === null ? '—' : Math.round(value * 100) + '%';

export function ReviewArchive({ reviews, onImport }) {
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
    setMessage(rejected ? unique + ' valid review file(s) read. ' + rejected + ' file(s) contained invalid data.'
      : unique + ' review file(s) read.');
  }

  return <section className="panel lab-card" aria-labelledby="lab-archive-heading">
    <h2 id="lab-archive-heading">Review agreement</h2>
    <div className="lab-actions">
      <label className="btn file">Import review JSON
        <input aria-label="Import review JSON" type="file" multiple accept=".json,application/json" onChange={read} />
      </label>
      {reviews.length > 0 && <label>Reviewer role <select aria-label="Filter imported reviews by role" value={role}
        onChange={(event) => setRole(event.target.value)}>
        <option value="">All roles</option>
        {Object.keys(agreement.roles).map((option) => <option key={option} value={option}>{ROLES[option]}</option>)}
      </select></label>}
    </div>
    {message && <p role="status" className="lab-inline-status">{message}</p>}
    {selected?.sessions > 0 && <>
      <p>{asPercent(selected.agreement)} agreement across {selected.sessions} review session(s).</p>
      <div className="lab-table-wrap"><table>
        <thead><tr><th scope="col">Parameter</th><th scope="col">Agreement</th><th scope="col">Correct</th><th scope="col">Wrong</th><th scope="col">Not sure</th></tr></thead>
        <tbody>{Object.entries(selected.parameters).map(([id, counts]) => <tr key={id}>
          <th scope="row">{parameterById(id)?.label ?? id}</th><td>{asPercent(counts.agreement)}</td><td>{counts.correct}</td>
          <td>{counts.wrong}</td><td>{counts.unsure}</td>
        </tr>)}</tbody>
      </table></div>
    </>}
  </section>;
}

import React, { useEffect, useState } from 'react';
import client from '../api/client';

const DOC_ICON = { profession: '💼', certification: '📜', examResult: '📝' };

export default function AdminVolunteers() {
  const [pending, setPending] = useState(null);

  const load = async () => {
    const { data } = await client.get('/volunteers/pending');
    setPending(data);
  };

  useEffect(() => {
    load();
  }, []);

  const review = async (userId, decision) => {
    const rejectionReason = decision === 'rejected' ? prompt('Reason for rejection (optional):') : undefined;
    await client.post(`/volunteers/${userId}/review`, { decision, rejectionReason });
    load();
  };

  return (
    <div className="admin-page">
      <h1>🛡️ Pending volunteer verifications</h1>

      {pending === null && (
        <>
          <div className="skeleton skeleton-card" />
          <div className="skeleton skeleton-card" />
        </>
      )}

      {pending?.length === 0 && (
        <div className="empty-state">
          <div className="empty-state-icon">✅</div>
          <p>Nothing pending review right now.</p>
        </div>
      )}

      {pending?.map((u) => (
        <div key={u._id} className="verification-card">
          <div className="match-card-head">
            <div className="match-avatar">{(u.displayName || '?').charAt(0).toUpperCase()}</div>
            <div>
              <h3>{u.displayName}</h3>
              <p className="hint">{u.realName}</p>
            </div>
          </div>
          <ul>
            {u.volunteerVerification.docs.map((d, i) => (
              <li key={i}>
                {DOC_ICON[d.type] || '📄'} {d.type}: {d.fileRef}
              </li>
            ))}
          </ul>
          <div className="actions">
            <button className="btn-primary-gradient" onClick={() => review(u._id, 'approved')}>✅ Approve</button>
            <button className="btn-danger-outline" onClick={() => review(u._id, 'rejected')}>✖ Reject</button>
          </div>
        </div>
      ))}
    </div>
  );
}

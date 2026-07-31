import React, { useEffect, useState } from 'react';
import { useParams } from 'react-router-dom';
import { jwtDecode } from 'jwt-decode';
import client from '../api/client';
import SmartBoard from '../components/SmartBoard';

export default function SessionRoom() {
  const { id } = useParams();
  const [session, setSession] = useState(null);
  const [completing, setCompleting] = useState(false);

  const userId = (() => {
    try {
      return jwtDecode(localStorage.getItem('token')).id;
    } catch {
      return null;
    }
  })();

  useEffect(() => {
    client.get(`/sessions/${id}`).then((res) => setSession(res.data));
  }, [id]);

  const complete = async () => {
    setCompleting(true);
    try {
      const { data } = await client.post(`/sessions/${id}/complete`);
      setSession(data.session);
      if (data.reviewLinks) {
        alert(
          'Session marked complete by both participants. Review links have been sent and expire in 15 days.'
        );
        console.log(data.reviewLinks);
      } else if (data.waitingForOther) {
        alert("Your confirmation is recorded. Waiting for the other participant to also mark it complete.");
      }
    } finally {
      setCompleting(false);
    }
  };

  if (!session) {
    return (
      <div className="session-room">
        <div className="page-header">
          <div className="skeleton skeleton-title" />
        </div>
        <div className="skeleton skeleton-board" />
      </div>
    );
  }

  const iConfirmed = (session.completedBy || []).map(String).includes(userId);
  const otherConfirmed = !session.completed && (session.completedBy || []).length > 0 && !iConfirmed;

  const buttonLabel = session.completed
    ? '✅ Completed'
    : completing
    ? 'Finishing...'
    : iConfirmed
    ? '⏳ Waiting for the other participant'
    : otherConfirmed
    ? '✅ Confirm completion (they already have)'
    : '✅ Mark session complete';

  return (
    <div className="session-room">
      <div className="page-header">
        <h1>🎓 Teaching session</h1>
        <button className="btn-primary-gradient" onClick={complete} disabled={completing || session.completed || iConfirmed}>
          {buttonLabel}
        </button>
      </div>
      {!session.completed && (session.completedBy || []).length > 0 && (
        <p className="hint">
          {iConfirmed
            ? "You've confirmed - the session will finish once the other participant confirms too."
            : "The other participant has marked this session complete - confirm to finish it."}
        </p>
      )}
      <SmartBoard sessionId={id} roomId={session.roomId} userId={userId} anonymousTeaching={false} />
    </div>
  );
}

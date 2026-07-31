import React, { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { jwtDecode } from 'jwt-decode';
import client from '../api/client';
import MatchCard from '../components/MatchCard';

// Barter matches are always both-directional (you teach AND learn in the same
// match); credit matches are one-directional, disambiguated by creditTeacherId.
function canTeachThem(match, userId) {
  return match.type !== 'credit' || String(match.creditTeacherId) === String(userId);
}
function canLearnFromThem(match, userId) {
  return match.type !== 'credit' || String(match.creditTeacherId) !== String(userId);
}

export default function Matches() {
  const [matches, setMatches] = useState([]);
  const [loading, setLoading] = useState(false);
  const [progress, setProgress] = useState(0);
  const userId = getUserIdFromToken();
  const navigate = useNavigate();

  function getUserIdFromToken() {
    const token = localStorage.getItem('token');
    if (!token) return null;
    try {
      return jwtDecode(token).id;
    } catch {
      return null;
    }
  }

  const load = async () => {
    const { data } = await client.get('/matches');
    setMatches(data);
  };

  useEffect(() => {
    load();
  }, []);

  const discover = async () => {
    setLoading(true);
    setProgress(8);
    const tick = setInterval(() => {
      setProgress((p) => (p < 88 ? p + (88 - p) * 0.15 : p));
    }, 200);
    try {
      await client.post('/matches/discover');
      await load();
      setProgress(100);
    } finally {
      clearInterval(tick);
      setTimeout(() => {
        setLoading(false);
        setProgress(0);
      }, 300);
    }
  };

  const accept = async (id) => {
    await client.post(`/matches/${id}/accept`);
    load();
  };

  const decline = async (id) => {
    await client.post(`/matches/${id}/decline`);
    load();
  };

  const enterSession = async (match) => {
    if (match.status === 'active') {
      const { data } = await client.post('/sessions', {
        swapRequestId: match._id,
        scheduledAt: new Date().toISOString()
      });
      navigate(`/sessions/${data._id}`);
    } else {
      const { data } = await client.get(`/sessions/by-swap/${match._id}`);
      navigate(`/sessions/${data._id}`);
    }
  };

  const teachMatches = matches.filter((m) => canTeachThem(m, userId));
  const learnMatches = matches.filter((m) => canLearnFromThem(m, userId));

  const renderGrid = (list, emptyText) =>
    list.length === 0 ? (
      <p className="hint">{emptyText}</p>
    ) : (
      <div className="match-grid">
        {list.map((m) => (
          <MatchCard
            key={m._id}
            match={m}
            currentUserId={userId}
            onAccept={accept}
            onDecline={decline}
            onEnterSession={enterSession}
          />
        ))}
      </div>
    );

  return (
    <div className="matches-page">
      <div className="page-header">
        <h1>Your matches</h1>
        <button className="btn-primary-gradient" onClick={discover} disabled={loading}>
          {loading ? 'Searching...' : 'Find new matches'}
        </button>
      </div>
      {loading && (
        <div className="match-progress">
          <div className="match-progress-label">Looking for matches...</div>
          <div className="match-progress-track">
            <div className="match-progress-fill" style={{ width: `${progress}%` }} />
          </div>
          <div className="match-progress-pct">{Math.round(progress)}%</div>
        </div>
      )}
      {matches.length === 0 && !loading && <p>No matches yet. Add skills to your profile and click "Find new matches".</p>}

      {matches.length > 0 && (
        <div className="matches-columns">
          <section>
            <h2>🎓 People you can teach</h2>
            {renderGrid(teachMatches, "No one to teach yet.")}
          </section>

          <section>
            <h2>📚 People you can learn from</h2>
            {renderGrid(learnMatches, "No one to learn from yet.")}
          </section>
        </div>
      )}
    </div>
  );
}

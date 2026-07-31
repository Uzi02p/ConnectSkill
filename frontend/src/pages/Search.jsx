import React, { useEffect, useState } from 'react';
import client from '../api/client';

export default function Search() {
  const [mode, setMode] = useState('learn-from'); // 'learn-from' | 'teach-them'
  const [skill, setSkill] = useState('');
  const [stateFilter, setStateFilter] = useState('');
  const [results, setResults] = useState([]);
  const [searched, setSearched] = useState(false);
  const [myCredits, setMyCredits] = useState(null);
  const [requestedIds, setRequestedIds] = useState([]);
  const [requestError, setRequestError] = useState('');

  useEffect(() => {
    client.get('/users/me').then((res) => setMyCredits(res.data.creditScore || 0));
  }, []);

  const search = async (e) => {
    e.preventDefault();
    const { data } = await client.get('/users/search', { params: { skill, state: stateFilter, mode } });
    setResults(data);
    setSearched(true);
    setRequestError('');
  };

  const switchMode = (next) => {
    setMode(next);
    setResults([]);
    setSearched(false);
    setRequestError('');
  };

  const requestToLearn = async (teacherId) => {
    setRequestError('');
    try {
      await client.post('/matches/request-credit-learning', { teacherId, skill: skill.trim() });
      setRequestedIds((ids) => [...ids, teacherId]);
    } catch (err) {
      setRequestError(err.response?.data?.error || 'Could not send request');
    }
  };

  const requestToTeach = async (studentId) => {
    setRequestError('');
    try {
      await client.post('/matches/request-credit-teaching', { studentId, skill: skill.trim() });
      setRequestedIds((ids) => [...ids, studentId]);
    } catch (err) {
      setRequestError(err.response?.data?.error || 'Could not send request');
    }
  };

  return (
    <div className="search-page">
      <h1>{mode === 'teach-them' ? '🎓 Find someone to teach' : '🔍 Find someone to learn from'}</h1>

      {mode === 'learn-from' && myCredits !== null && (
        <p className="hint">🪙 Your credit balance: <strong>{myCredits}</strong> — earned by teaching, spent by learning.</p>
      )}

      <div className="auth-mode-toggle search-mode-toggle">
        <button type="button" className={mode === 'learn-from' ? 'active' : ''} onClick={() => switchMode('learn-from')}>
          🔍 Learn from someone
        </button>
        <button type="button" className={mode === 'teach-them' ? 'active' : ''} onClick={() => switchMode('teach-them')}>
          🎓 Teach someone
        </button>
      </div>

      <form onSubmit={search} className="search-form">
        <div className="search-icon-input">
          <span className="search-icon">🔍</span>
          <input
            placeholder={mode === 'teach-them' ? 'Skill you can teach... (e.g. java)' : 'Search skill... (e.g. java)'}
            value={skill}
            onChange={(e) => setSkill(e.target.value)}
          />
        </div>
        <input
          placeholder="State (optional)"
          value={stateFilter}
          onChange={(e) => setStateFilter(e.target.value)}
        />
        <button type="submit" className="btn-primary-gradient">Search</button>
      </form>

      {requestError && <p className="error">{requestError}</p>}

      {searched && results.length === 0 && (
        <div className="empty-state">
          <div className="empty-state-icon">🔍</div>
          <p>
            {mode === 'teach-them'
              ? "No one wants to learn that skill yet. Try a different skill or clear the state filter."
              : 'No one matches that search yet. Try a different skill or clear the state filter.'}
          </p>
        </div>
      )}

      <ul className="results-list">
        {results.map((u) => (
          <li key={u._id}>
            <strong>{u.displayName}</strong> ({u.realName}) · {u.location?.state || '—'} · ⭐{' '}
            {u.avgRating || 0}
            {mode === 'teach-them' ? (
              <>
                <div>📚 Wants to learn: {u.skillsToLearn.map((s) => s.skill).join(', ') || 'none listed'}</div>
                {skill.trim() && (
                  requestedIds.includes(u._id) ? (
                    <span className="status-badge status-active">✅ Request sent</span>
                  ) : (
                    <button
                      className="btn-primary-gradient search-request-btn"
                      onClick={() => requestToTeach(u._id)}
                    >
                      🎓 Offer to teach "{skill.trim()}" (earn 1 credit)
                    </button>
                  )
                )}
              </>
            ) : (
              <>
                <div>🎓 Teaches: {u.skillsToTeach.map((s) => s.skill).join(', ') || 'none listed'}</div>
                {skill.trim() && (
                  requestedIds.includes(u._id) ? (
                    <span className="status-badge status-active">✅ Request sent</span>
                  ) : (
                    <button
                      className="btn-primary-gradient search-request-btn"
                      title={!myCredits ? 'Your balance will go to -1 until you teach someone to earn it back' : ''}
                      onClick={() => requestToLearn(u._id)}
                    >
                      🪙 Request to learn "{skill.trim()}" (1 credit)
                    </button>
                  )
                )}
              </>
            )}
          </li>
        ))}
      </ul>
    </div>
  );
}

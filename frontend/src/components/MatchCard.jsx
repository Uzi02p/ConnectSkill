import React, { useState } from 'react';

const STATUS_LABEL = {
  matched: 'Awaiting acceptance',
  active: 'Ready to start',
  scheduled: 'Session scheduled',
  completed: 'Completed',
  rejected: 'Declined'
};

function SkillChips({ title, skills }) {
  if (!skills?.length) return null;
  return (
    <div className="mini-skill-group">
      <span className="mini-skill-title">{title}</span>
      <div className="mini-skill-chips">
        {skills.map((s, i) => (
          <span key={i} className="mini-skill-chip">💡 {s.skill}</span>
        ))}
      </div>
    </div>
  );
}

export default function MatchCard({ match, currentUserId, onAccept, onDecline, onEnterSession }) {
  const [expanded, setExpanded] = useState(false);
  const isUserA = String(match.userA._id) === String(currentUserId);
  const other = isUserA ? match.userB : match.userA;
  const myAcceptance = isUserA ? match.acceptedByA : match.acceptedByB;
  const theirAcceptance = isUserA ? match.acceptedByB : match.acceptedByA;

  const isCredit = match.type === 'credit';
  const isMyOfferOfCreditTeaching = isCredit && String(match.creditTeacherId) === String(currentUserId);

  return (
    <div className="match-card">
      <div className="match-card-head">
        <div className="match-avatar">{other.anonymousTeaching ? '🕶️' : (other.displayName || '?').charAt(0).toUpperCase()}</div>
        <div>
          <h3>{other.displayName}</h3>
          <p className="hint">
            {other.realName} · 📍 {other.location?.state || 'Unknown state'} · ⭐ {other.avgRating || 0} ({other.totalRatings || 0})
          </p>
        </div>
      </div>

      <div className="match-badges">
        <span className={`hero-badge ${other.anonymousTeaching ? 'hero-badge-amber' : 'hero-badge-green'}`}>
          🎥 {other.anonymousTeaching ? 'Camera Hidden' : 'Camera On'}
        </span>
        <span className="hero-badge">🎓 {(other.skillsToTeach?.length || 0)} teaches</span>
        <span className="hero-badge">📚 {(other.skillsToLearn?.length || 0)} learning</span>
        {isCredit && <span className="hero-badge hero-badge-amber">🪙 Credit-based</span>}
      </div>

      {isCredit ? (
        <p className="match-exchange">
          {isMyOfferOfCreditTeaching
            ? <>🪙 You'll teach <strong>{other.displayName}</strong> <strong>{match.skillATeaches}</strong> (earn 1 credit)</>
            : <>🪙 <strong>{other.displayName}</strong> will teach you <strong>{match.skillATeaches}</strong> (costs 1 credit)</>}
        </p>
      ) : (
        <p className="match-exchange">
          🎓 You teach <strong>{isUserA ? match.skillATeaches : match.skillBTeaches}</strong> in exchange for{' '}
          <strong>{isUserA ? match.skillBTeaches : match.skillATeaches}</strong>
        </p>
      )}

      <button className="link-toggle" onClick={() => setExpanded((v) => !v)}>
        {expanded ? '▲ Hide full profile' : '▼ View full profile'}
      </button>
      {expanded && (
        <div className="match-profile-expanded">
          <SkillChips title="🎓 Skills they teach" skills={other.skillsToTeach} />
          <SkillChips title="📚 Skills they want to learn" skills={other.skillsToLearn} />
        </div>
      )}

      <span className={`status-badge status-${match.status}`}>{STATUS_LABEL[match.status] || match.status}</span>
      {match.status === 'matched' && (
        <p className="hint match-acceptance">
          You: {myAcceptance ? '✅ accepted' : '⏳ pending'} · Them: {theirAcceptance ? '✅ accepted' : '⏳ pending'}
        </p>
      )}

      {match.status === 'matched' && !myAcceptance && (
        <div className="actions">
          <button className="btn-primary-gradient" onClick={() => onAccept(match._id)}>Accept</button>
          <button className="btn-danger-outline" onClick={() => onDecline(match._id)}>Decline</button>
        </div>
      )}
      {match.status === 'active' && (
        <div className="actions">
          <button className="btn-primary-gradient" onClick={() => onEnterSession(match)}>▶ Start session</button>
        </div>
      )}
      {(match.status === 'scheduled' || match.status === 'completed') && (
        <div className="actions">
          <button className="btn-primary-gradient" onClick={() => onEnterSession(match)}>
            {match.status === 'completed' ? '👁 View session' : '▶ Join session'}
          </button>
        </div>
      )}
    </div>
  );
}

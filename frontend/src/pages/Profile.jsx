import React, { useEffect, useState } from 'react';
import client from '../api/client';

const PROFICIENCY = {
  beginner: { label: 'Beginner', dot: '⚪' },
  intermediate: { label: 'Intermediate', dot: '🟡' },
  advanced: { label: 'Advanced', dot: '🟢' },
  expert: { label: 'Expert', dot: '🔵' }
};

function Stars({ value }) {
  const rounded = Math.round(value || 0);
  return (
    <span className="stars" aria-label={`${value?.toFixed?.(1) ?? 0} out of 5 stars`}>
      {[1, 2, 3, 4, 5].map((n) => (
        <span key={n} className={n <= rounded ? 'star filled' : 'star'}>★</span>
      ))}
    </span>
  );
}

function SkillChip({ skill, onEdit, onRemove, editing, onSaveEdit, onDraftChange }) {
  const prof = PROFICIENCY[skill.proficiency] || PROFICIENCY.intermediate;

  if (editing) {
    return (
      <div className="skill-chip skill-chip-editing">
        <input
          className="skill-name-input"
          autoFocus
          value={skill.skill}
          onChange={(e) => onDraftChange('skill', e.target.value)}
        />
        <select value={skill.proficiency} onChange={(e) => onDraftChange('proficiency', e.target.value)}>
          {Object.entries(PROFICIENCY).map(([value, { label }]) => (
            <option key={value} value={value}>{label}</option>
          ))}
        </select>
        <button className="chip-icon-btn" onClick={onSaveEdit} title="Save">✅</button>
      </div>
    );
  }

  return (
    <div className="skill-chip">
      <span className="skill-chip-name">💡 {skill.skill}</span>
      <span className="skill-chip-proficiency">{prof.dot} {prof.label}</span>
      <span className="skill-chip-actions">
        <button className="chip-icon-btn" onClick={onEdit} title="Edit">✏️</button>
        <button className="chip-icon-btn" onClick={onRemove} title="Remove">🗑️</button>
      </span>
    </div>
  );
}

function EmptyState({ label, onAdd }) {
  return (
    <div className="empty-state">
      <div className="empty-state-icon">🎯</div>
      <p>You haven't added any {label} yet.</p>
      <button onClick={onAdd}>+ Add Skill</button>
    </div>
  );
}

export default function Profile() {
  const [user, setUser] = useState(null);
  const [stats, setStats] = useState(null);
  const [newTeach, setNewTeach] = useState('');
  const [newTeachLevel, setNewTeachLevel] = useState('intermediate');
  const [newLearn, setNewLearn] = useState('');
  const [newLearnLevel, setNewLearnLevel] = useState('intermediate');
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState('');
  const [saveSuccess, setSaveSuccess] = useState(false);
  const [editing, setEditing] = useState(null); // { list, index }

  useEffect(() => {
    client.get('/users/me').then((res) => setUser(res.data));
    client.get('/sessions/stats/me').then((res) => setStats(res.data)).catch(() => setStats({ totalSessions: 0, completedSessions: 0 }));
  }, []);

  if (!user) {
    return (
      <div className="profile-page">
        <div className="skeleton skeleton-card" style={{ height: 160 }} />
        <div className="skeleton skeleton-title" />
        <div className="skeleton skeleton-card" />
        <div className="skeleton skeleton-card" />
      </div>
    );
  }

  const persistSkills = async (list, updated) => {
    const previous = user[list];
    setUser({ ...user, [list]: updated });
    setSaveError('');
    try {
      const { data } = await client.patch('/users/me', { [list]: updated });
      setUser(data);
    } catch (err) {
      setUser((current) => ({ ...current, [list]: previous }));
      setSaveError(err.response?.data?.error || 'Failed to save skill changes');
    }
  };

  const addSkill = (list, value, setValue, level, setLevel) => {
    if (!value.trim()) return;
    const updated = [...user[list], { skill: value.trim().toLowerCase(), proficiency: level }];
    setValue('');
    setLevel('intermediate');
    persistSkills(list, updated);
  };

  const removeSkill = (list, index) => {
    const updated = user[list].filter((_, i) => i !== index);
    persistSkills(list, updated);
  };

  const draftChange = (list, index, field, value) => {
    const updated = user[list].map((s, i) => (i === index ? { ...s, [field]: value } : s));
    setUser({ ...user, [list]: updated });
  };

  const saveSkillEdit = (list, index) => {
    const updated = user[list].map((s, i) =>
      i === index ? { ...s, skill: s.skill.trim().toLowerCase() } : s
    );
    if (!updated[index].skill) return;
    setEditing(null);
    persistSkills(list, updated);
  };

  const renderSkillSection = (list, label, focusInputId) =>
    user[list].length === 0 ? (
      <EmptyState label={label} onAdd={() => document.getElementById(focusInputId)?.focus()} />
    ) : (
      <div className="skill-grid">
        {user[list].map((s, i) => (
          <SkillChip
            key={i}
            skill={s}
            editing={editing?.list === list && editing?.index === i}
            onEdit={() => setEditing({ list, index: i })}
            onRemove={() => removeSkill(list, i)}
            onSaveEdit={() => saveSkillEdit(list, i)}
            onDraftChange={(field, value) => draftChange(list, i, field, value)}
          />
        ))}
      </div>
    );

  const save = async () => {
    setSaving(true);
    setSaveError('');
    setSaveSuccess(false);
    try {
      const { data } = await client.patch('/users/me', {
        bio: user.bio,
        skillsToTeach: user.skillsToTeach,
        skillsToLearn: user.skillsToLearn,
        anonymousTeaching: user.anonymousTeaching
      });
      setUser(data);
      setSaveSuccess(true);
    } catch (err) {
      setSaveError(err.response?.data?.error || 'Failed to save profile');
    } finally {
      setSaving(false);
    }
  };

  const totalSkills = user.skillsToTeach.length + user.skillsToLearn.length;

  return (
    <div className="profile-page">
      <div className="hero-card">
        <div className="hero-avatar">
          {user.anonymousTeaching ? '🕶️' : (user.displayName || '?').charAt(0).toUpperCase()}
        </div>
        <div className="hero-info">
          <h1>{user.displayName}</h1>
          <div className="hero-rating">
            <Stars value={user.avgRating} />
            <span className="hero-rating-text">
              {user.avgRating?.toFixed ? user.avgRating.toFixed(1) : user.avgRating} ({user.totalRatings} reviews)
            </span>
          </div>
          <div className="hero-badges">
            <span className="hero-badge">📍 {user.location?.state || 'No state set'}</span>
            <span className={`hero-badge ${user.anonymousTeaching ? 'hero-badge-amber' : 'hero-badge-green'}`}>
              🎥 {user.anonymousTeaching ? 'Camera Hidden' : 'Camera On'}
            </span>
            <span className="hero-badge">🎓 {totalSkills} Skills</span>
            <span className="hero-badge">👥 {stats ? stats.totalSessions : '…'} Sessions</span>
            <span className="hero-badge hero-badge-amber">🪙 {user.creditScore || 0} Credits</span>
          </div>
        </div>
      </div>

      <div className="stats-grid">
        <div className="stat-tile">
          <div className="stat-icon">⭐</div>
          <div className="stat-value">{user.avgRating?.toFixed ? user.avgRating.toFixed(1) : user.avgRating}</div>
          <div className="stat-label">Rating</div>
        </div>
        <div className="stat-tile">
          <div className="stat-icon">📚</div>
          <div className="stat-value">{totalSkills}</div>
          <div className="stat-label">Skills</div>
        </div>
        <div className="stat-tile">
          <div className="stat-icon">🎓</div>
          <div className="stat-value">{stats ? stats.totalSessions : '…'}</div>
          <div className="stat-label">Sessions</div>
        </div>
        <div className="stat-tile">
          <div className="stat-icon">🏆</div>
          <div className="stat-value">{stats ? stats.completedSessions : '…'}</div>
          <div className="stat-label">Completed</div>
        </div>
        <div className="stat-tile">
          <div className="stat-icon">🪙</div>
          <div className="stat-value">{user.creditScore || 0}</div>
          <div className="stat-label">Credits</div>
        </div>
      </div>

      <label className="teacher-toggle camera-toggle">
        <input
          type="checkbox"
          checked={user.anonymousTeaching}
          onChange={(e) => setUser({ ...user, anonymousTeaching: e.target.checked })}
        />
        <span className="teacher-toggle-track"><span className="teacher-toggle-thumb" /></span>
        🎥 Teach with camera off / avatar only (identity hidden during sessions)
      </label>

      <section>
        <h2>🎓 Skills I Teach</h2>
        {renderSkillSection('skillsToTeach', 'skills to teach', 'add-teach-input')}
        <div className="add-skill-form">
          <div className="floating-input">
            <input id="add-teach-input" placeholder=" " value={newTeach} onChange={(e) => setNewTeach(e.target.value)} />
            <label>Skill name (e.g. java)</label>
          </div>
          <select value={newTeachLevel} onChange={(e) => setNewTeachLevel(e.target.value)}>
            {Object.entries(PROFICIENCY).map(([value, { label }]) => (
              <option key={value} value={value}>{label}</option>
            ))}
          </select>
          <button className="btn-primary-gradient" onClick={() => addSkill('skillsToTeach', newTeach, setNewTeach, newTeachLevel, setNewTeachLevel)}>
            + Add Skill
          </button>
        </div>
      </section>

      <section>
        <h2>📚 Skills I Want to Learn</h2>
        {renderSkillSection('skillsToLearn', 'skills to learn', 'add-learn-input')}
        <div className="add-skill-form">
          <div className="floating-input">
            <input id="add-learn-input" placeholder=" " value={newLearn} onChange={(e) => setNewLearn(e.target.value)} />
            <label>Skill name (e.g. spanish)</label>
          </div>
          <select value={newLearnLevel} onChange={(e) => setNewLearnLevel(e.target.value)}>
            {Object.entries(PROFICIENCY).map(([value, { label }]) => (
              <option key={value} value={value}>{label}</option>
            ))}
          </select>
          <button className="btn-primary-gradient" onClick={() => addSkill('skillsToLearn', newLearn, setNewLearn, newLearnLevel, setNewLearnLevel)}>
            + Add Skill
          </button>
        </div>
      </section>

      <button className="btn-primary-gradient" onClick={save} disabled={saving}>
        {saving ? 'Saving...' : 'Save profile'}
      </button>
      {saveError && <p className="error">{saveError}</p>}
      {saveSuccess && <p className="success">Profile saved.</p>}
    </div>
  );
}

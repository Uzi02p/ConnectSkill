import React, { useEffect, useState } from 'react';
import { useParams } from 'react-router-dom';
import client from '../api/client';

export default function ReviewForm() {
  const { token } = useParams();
  const [reviewee, setReviewee] = useState(null);
  const [error, setError] = useState('');
  const [rating, setRating] = useState(5);
  const [hoverRating, setHoverRating] = useState(0);
  const [comment, setComment] = useState('');
  const [submitted, setSubmitted] = useState(false);

  useEffect(() => {
    client
      .get(`/reviews/token/${token}`)
      .then((res) => setReviewee(res.data.reviewee))
      .catch((err) => setError(err.response?.data?.error || 'This link is invalid.'));
  }, [token]);

  const submit = async (e) => {
    e.preventDefault();
    try {
      await client.post(`/reviews/token/${token}`, { rating, comment });
      setSubmitted(true);
    } catch (err) {
      setError(err.response?.data?.error || 'Could not submit review');
    }
  };

  if (error) {
    return (
      <div className="review-page">
        <div className="empty-state">
          <div className="empty-state-icon">⚠️</div>
          <p className="error">{error}</p>
        </div>
      </div>
    );
  }
  if (submitted) {
    return (
      <div className="review-page">
        <div className="empty-state">
          <div className="empty-state-icon">🎉</div>
          <p>Thanks for your feedback!</p>
        </div>
      </div>
    );
  }
  if (!reviewee) {
    return (
      <div className="review-page">
        <div className="skeleton skeleton-title" />
        <div className="skeleton skeleton-card" />
      </div>
    );
  }

  return (
    <div className="review-page">
      <div className="hero-card">
        <div className="hero-avatar">{(reviewee.displayName || '?').charAt(0).toUpperCase()}</div>
        <div className="hero-info">
          <h1>Rate your session with {reviewee.displayName}</h1>
          <p className="hint">⏳ This link expires 15 days after your session and can only be used once.</p>
        </div>
      </div>

      <form onSubmit={submit}>
        <label>⭐ Rating</label>
        <div className="star-picker">
          {[1, 2, 3, 4, 5].map((n) => (
            <button
              type="button"
              key={n}
              className={`star-picker-btn${n <= (hoverRating || rating) ? ' filled' : ''}`}
              onMouseEnter={() => setHoverRating(n)}
              onMouseLeave={() => setHoverRating(0)}
              onClick={() => setRating(n)}
              aria-label={`${n} star${n > 1 ? 's' : ''}`}
            >
              ★
            </button>
          ))}
          <span className="hint">{rating} / 5</span>
        </div>

        <label>💬 Comment</label>
        <textarea value={comment} onChange={(e) => setComment(e.target.value)} rows={4} placeholder="How did the session go?" />

        <button type="submit" className="btn-primary-gradient">Submit review</button>
      </form>
    </div>
  );
}

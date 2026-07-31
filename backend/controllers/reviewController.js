const Review = require('../models/Review');
const User = require('../models/User');

/** Public (token-based) fetch of a review form - no login required, just the link */
exports.getReviewByToken = async (req, res) => {
  const review = await Review.findOne({ reviewToken: req.params.token })
    .populate('revieweeId', 'displayName realName');

  if (!review) return res.status(404).json({ error: 'Review link not found' });

  if (review.isExpired()) {
    review.status = 'expired';
    await review.save();
  }

  if (review.status === 'expired') {
    return res.status(410).json({ error: 'This review link has expired (15-day window passed)' });
  }
  if (review.status === 'submitted') {
    return res.status(409).json({ error: 'This review has already been submitted' });
  }

  res.json({
    reviewee: review.revieweeId,
    expiresAt: review.expiresAt
  });
};

/** Submit a review via its single-use token */
exports.submitReview = async (req, res) => {
  const { rating, comment, tags } = req.body;
  const review = await Review.findOne({ reviewToken: req.params.token });

  if (!review) return res.status(404).json({ error: 'Review link not found' });

  if (review.isExpired()) {
    review.status = 'expired';
    await review.save();
    return res.status(410).json({ error: 'This review link has expired' });
  }
  if (review.status === 'submitted') {
    return res.status(409).json({ error: 'Already submitted' });
  }
  if (!rating || rating < 1 || rating > 5) {
    return res.status(400).json({ error: 'Rating must be between 1 and 5' });
  }

  review.rating = rating;
  review.comment = comment || '';
  review.tags = tags || [];
  review.status = 'submitted';
  review.submittedAt = new Date();
  await review.save();

  // Recompute reviewee's aggregate rating
  const reviewee = await User.findById(review.revieweeId);
  const newTotal = reviewee.totalRatings + 1;
  const newAvg = (reviewee.avgRating * reviewee.totalRatings + rating) / newTotal;
  reviewee.avgRating = Math.round(newAvg * 100) / 100;
  reviewee.totalRatings = newTotal;
  await reviewee.save();

  res.json({ message: 'Review submitted, thank you.' });
};

/** List reviews received by a user (public, for profile display) */
exports.getReviewsForUser = async (req, res) => {
  const reviews = await Review.find({ revieweeId: req.params.userId, status: 'submitted' })
    .populate('reviewerId', 'displayName')
    .sort('-submittedAt');
  res.json(reviews);
};

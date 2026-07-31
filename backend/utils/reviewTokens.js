const { v4: uuidv4 } = require('uuid');
const cron = require('node-cron');
const Review = require('../models/Review');

const WINDOW_DAYS = Review.REVIEW_WINDOW_DAYS;

function generateExpiringToken() {
  const reviewToken = uuidv4();
  const expiresAt = new Date(Date.now() + WINDOW_DAYS * 24 * 60 * 60 * 1000);
  return { reviewToken, expiresAt };
}

/**
 * Creates the pair of review records (one per participant) for a completed session.
 * Each gets its own single-use, 15-day-expiring token/link.
 */
async function createReviewPairForSession(session) {
  const [userA, userB] = session.participants;

  const tokenA = generateExpiringToken();
  const tokenB = generateExpiringToken();

  const reviewA = await Review.create({
    sessionId: session._id,
    reviewerId: userA,
    revieweeId: userB,
    reviewToken: tokenA.reviewToken,
    expiresAt: tokenA.expiresAt
  });

  const reviewB = await Review.create({
    sessionId: session._id,
    reviewerId: userB,
    revieweeId: userA,
    reviewToken: tokenB.reviewToken,
    expiresAt: tokenB.expiresAt
  });

  // In production: send emails/in-app notifications with links like
  // `${CLIENT_URL}/review/${reviewToken}`
  return [reviewA, reviewB];
}

/**
 * Scheduled job: run daily, mark any pending review whose window has passed as 'expired'.
 * Call this once at server startup.
 */
function startReviewExpiryJob() {
  cron.schedule('0 2 * * *', async () => {
    const now = new Date();
    const result = await Review.updateMany(
      { status: 'pending', expiresAt: { $lt: now } },
      { $set: { status: 'expired' } }
    );
    if (result.modifiedCount) {
      console.log(`Expired ${result.modifiedCount} review link(s).`);
    }
  });
}

module.exports = { createReviewPairForSession, startReviewExpiryJob };

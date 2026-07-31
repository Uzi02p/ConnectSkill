const mongoose = require('mongoose');

const REVIEW_WINDOW_DAYS = 15;

const reviewSchema = new mongoose.Schema(
  {
    sessionId: { type: mongoose.Schema.Types.ObjectId, ref: 'Session', required: true },
    reviewerId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
    revieweeId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },

    reviewToken: { type: String, required: true, unique: true },
    expiresAt: { type: Date, required: true },

    status: { type: String, enum: ['pending', 'submitted', 'expired'], default: 'pending' },

    rating: { type: Number, min: 1, max: 5 },
    comment: { type: String, maxlength: 1000 },
    tags: [{ type: String }], // e.g. punctual, clear, patient

    submittedAt: Date
  },
  { timestamps: true }
);

reviewSchema.statics.REVIEW_WINDOW_DAYS = REVIEW_WINDOW_DAYS;

reviewSchema.methods.isExpired = function () {
  return this.status === 'pending' && new Date() > this.expiresAt;
};

module.exports = mongoose.model('Review', reviewSchema);

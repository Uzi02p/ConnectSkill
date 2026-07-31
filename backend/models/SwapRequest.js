const mongoose = require('mongoose');

/**
 * Represents a proposed or active barter between two users.
 * Created either by the matching engine (system-detected mutual fit)
 * or directly by a user initiating contact.
 *
 * Status lifecycle:
 *   matched -> (both accept) -> active -> scheduled -> completed
 *   matched -> (either declines / timeout) -> rejected
 */
const swapRequestSchema = new mongoose.Schema(
  {
    userA: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
    userB: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },

    // What A teaches B, and what B teaches A (true two-way barter). For 'credit'
    // requests this is one-directional, so skillBTeaches is unused.
    skillATeaches: { type: String, required: true, lowercase: true, trim: true },
    skillBTeaches: {
      type: String,
      lowercase: true,
      trim: true,
      required: function () { return this.type === 'barter'; }
    },

    // 'barter': the original mutual two-way exchange, matched by the algorithm, no
    // credits involved. 'credit': a one-directional request a user sends directly to
    // a teacher found via search - no reciprocal skill needed, paid for with credits
    // (see creditTeacherId) instead. Credits move only once the session completes.
    type: { type: String, enum: ['barter', 'credit'], default: 'barter' },
    creditTeacherId: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },

    source: { type: String, enum: ['system_match', 'user_initiated'], default: 'system_match' },
    matchScore: { type: Number, default: 0 },

    acceptedByA: { type: Boolean, default: false },
    acceptedByB: { type: Boolean, default: false },

    status: {
      type: String,
      enum: ['matched', 'active', 'scheduled', 'completed', 'rejected', 'cancelled'],
      default: 'matched'
    },

    scheduledSlots: [{ date: Date, note: String }]
  },
  { timestamps: true }
);

swapRequestSchema.methods.checkMutualAcceptance = function () {
  if (this.acceptedByA && this.acceptedByB) {
    this.status = 'active';
  }
  return this.status;
};

module.exports = mongoose.model('SwapRequest', swapRequestSchema);

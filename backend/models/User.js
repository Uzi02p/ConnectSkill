const mongoose = require('mongoose');

const skillEntrySchema = new mongoose.Schema(
  {
    skill: { type: String, required: true, trim: true, lowercase: true },
    proficiency: { type: String, enum: ['beginner', 'intermediate', 'advanced', 'expert'], default: 'intermediate' },
    yearsExp: { type: Number, default: 0 },
    priority: { type: Number, default: 1 } // used for skillsToLearn ranking
  },
  { _id: false }
);

const userSchema = new mongoose.Schema(
  {
    // Always visible fields (per product decision: username, real name, state are public at all times)
    displayName: { type: String, required: true, trim: true, unique: true },
    realName: { type: String, required: true, trim: true },

    email: { type: String, required: true, unique: true, lowercase: true, trim: true },
    passwordHash: { type: String, required: true },

    // OTP email login: short-lived, hashed like a password, single-use, throttled after
    // a handful of wrong attempts so a 6-digit code can't just be brute-forced.
    otpHash: { type: String, select: false },
    otpExpiresAt: { type: Date, select: false },
    otpAttempts: { type: Number, default: 0, select: false },

    // Location: state is always visible. Precise location is stored (optional) but NEVER
    // returned by the API / serialized to clients, even after a swap is accepted.
    location: {
      state: { type: String, trim: true },
      precise: {
        lat: { type: Number, select: false },
        lng: { type: Number, select: false }
      }
    },

    bio: { type: String, trim: true, maxlength: 1000 },

    skillsToTeach: [skillEntrySchema],
    skillsToLearn: [skillEntrySchema],

    // Anonymous teaching: camera off / avatar-only, meeting links never exposed in UI
    anonymousTeaching: { type: Boolean, default: false },
    avatarUrl: { type: String, default: '' },

    role: { type: String, enum: ['member', 'volunteer', 'admin'], default: 'member' },

    avgRating: { type: Number, default: 0 },
    totalRatings: { type: Number, default: 0 },
    totalSessions: { type: Number, default: 0 },

    // Credit economy: +1 for teaching a one-directional 'credit' session, -1 for
    // learning one. New users get 3 free credits so they can learn right away without
    // teaching first. Mutual barter swaps (SwapRequest.type === 'barter') never touch this.
    creditScore: { type: Number, default: 3 },

    volunteerVerification: {
      status: { type: String, enum: ['none', 'pending', 'approved', 'rejected'], default: 'none' },
      docs: [
        {
          type: { type: String, enum: ['profession', 'certification', 'examResult'] },
          fileRef: String,
          uploadedAt: { type: Date, default: Date.now }
        }
      ],
      reviewedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
      reviewedAt: Date,
      rejectionReason: String
    }
  },
  { timestamps: true }
);

// Never send precise location or password hash to clients
userSchema.methods.toJSON = function () {
  const obj = this.toObject();
  delete obj.passwordHash;
  if (obj.location) delete obj.location.precise;
  return obj;
};

// Email is gated: only expose to the other party once a swap is accepted.
// This helper is used by controllers when building a response for a given viewer.
userSchema.methods.toPublicProfile = function ({ swapAccepted = false } = {}) {
  const obj = this.toJSON();
  if (!swapAccepted) {
    delete obj.email;
  }
  return obj;
};

module.exports = mongoose.model('User', userSchema);

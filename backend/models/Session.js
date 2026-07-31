const mongoose = require('mongoose');

const sessionSchema = new mongoose.Schema(
  {
    swapRequestId: { type: mongoose.Schema.Types.ObjectId, ref: 'SwapRequest', required: true },
    participants: [{ type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true }],

    scheduledAt: { type: Date, required: true },
    durationMinutes: { type: Number, default: 60 },

    // Whiteboard room id used by the socket layer; never exposes any external meeting link
    roomId: { type: String, required: true, unique: true },

    // Session only flips to completed once BOTH participants confirm - either side
    // marking it alone just records their own confirmation and waits for the other.
    completedBy: [{ type: mongoose.Schema.Types.ObjectId, ref: 'User' }],
    completed: { type: Boolean, default: false },
    completedAt: Date,

    // Whiteboard persistence: periodic snapshots (base64 image or JSON stroke diff) rather
    // than full raw stroke history, to keep documents small.
    whiteboardSnapshots: [
      {
        savedAt: { type: Date, default: Date.now },
        dataUrl: String // exported board image/PDF ref
      }
    ],

    // Full board state (Fabric.js scene per page), used to resume a session and to
    // authoritatively sync a newly-joined participant. Uploaded images/PDF-page
    // rasters are referenced by served URL inside each page's `json`, never
    // embedded as base64, to stay well under Mongo's 16MB document cap.
    boardState: {
      pages: [
        {
          id: String,
          name: String,
          json: String
        }
      ],
      activePageId: String,
      version: { type: Number, default: 0 }
    },

    // Teacher/student board permissions - manually claimed, no default holder.
    teacherId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
    locked: { type: Boolean, default: false },
    studentCanDraw: { type: Boolean, default: false }
  },
  { timestamps: true }
);

module.exports = mongoose.model('Session', sessionSchema);

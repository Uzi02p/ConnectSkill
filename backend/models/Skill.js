const mongoose = require('mongoose');

const skillSchema = new mongoose.Schema(
  {
    name: { type: String, required: true, unique: true, trim: true, lowercase: true },
    category: { type: String, trim: true, default: 'general' }
  },
  { timestamps: true }
);

skillSchema.index({ name: 'text' });

module.exports = mongoose.model('Skill', skillSchema);

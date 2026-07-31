const User = require('../models/User');

/** Uploads a single verification document (image or PDF), returns its served URL */
exports.upload = (req, res) => {
  if (!req.file) return res.status(400).json({ error: 'No file uploaded' });
  res.status(201).json({ url: `/uploads/volunteer-docs/${req.file.filename}` });
};

/** Volunteer submits proof of expertise: profession, certification, or exam result */
exports.submitVerification = async (req, res) => {
  const { docs } = req.body; // [{ type: 'profession'|'certification'|'examResult', fileRef }]

  if (!Array.isArray(docs) || docs.length === 0) {
    return res.status(400).json({ error: 'At least one verification document is required' });
  }

  const validTypes = ['profession', 'certification', 'examResult'];
  for (const d of docs) {
    if (!validTypes.includes(d.type) || !d.fileRef) {
      return res.status(400).json({ error: 'Each doc needs a valid type and fileRef' });
    }
  }

  const user = await User.findByIdAndUpdate(
    req.user.id,
    {
      'volunteerVerification.status': 'pending',
      'volunteerVerification.docs': docs
    },
    { new: true }
  );

  res.json({ message: 'Submitted for admin review', verification: user.volunteerVerification });
};

/** Admin: list pending verifications */
exports.listPending = async (req, res) => {
  const users = await User.find({ 'volunteerVerification.status': 'pending' }).select(
    'displayName realName volunteerVerification'
  );
  res.json(users);
};

/** Admin: approve or reject a volunteer's verification */
exports.reviewVerification = async (req, res) => {
  const { decision, rejectionReason } = req.body; // decision: 'approved' | 'rejected'
  if (!['approved', 'rejected'].includes(decision)) {
    return res.status(400).json({ error: 'decision must be approved or rejected' });
  }

  const update = {
    'volunteerVerification.status': decision,
    'volunteerVerification.reviewedBy': req.user.id,
    'volunteerVerification.reviewedAt': new Date()
  };
  if (decision === 'rejected') {
    update['volunteerVerification.rejectionReason'] = rejectionReason || '';
  } else {
    update.role = 'volunteer';
  }

  const user = await User.findByIdAndUpdate(req.params.userId, update, { new: true });
  if (!user) return res.status(404).json({ error: 'User not found' });

  res.json(user);
};

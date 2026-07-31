const User = require('../models/User');
const SwapRequest = require('../models/SwapRequest');

exports.getMe = async (req, res) => {
  try {
    const user = await User.findById(req.user.id);
    if (!user) return res.status(404).json({ error: 'User not found' });
    res.json(user);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
};

exports.updateMe = async (req, res) => {
  try {
    const allowed = [
      'realName',
      'bio',
      'skillsToTeach',
      'skillsToLearn',
      'anonymousTeaching',
      'avatarUrl'
    ];
    const updates = {};
    for (const key of allowed) {
      if (req.body[key] !== undefined) updates[key] = req.body[key];
    }
    // location.state can be updated, but precise location is never accepted from client input here
    if (req.body.locationState !== undefined) {
      updates['location.state'] = req.body.locationState;
    }

    const user = await User.findByIdAndUpdate(req.user.id, updates, {
      new: true,
      runValidators: true
    });
    if (!user) return res.status(404).json({ error: 'User not found' });
    res.json(user);
  } catch (err) {
    res.status(400).json({ error: err.message });
  }
};

/**
 * Search users by skill (teach or learn) and optional state filter.
 * All users are searchable (no private tier). Real name, username and state
 * are always visible; email stays gated until a swap between the two users
 * has been accepted.
 */
exports.searchUsers = async (req, res) => {
  const { skill, state, mode } = req.query;
  const query = {};

  // mode 'teach-them' finds people who want to LEARN this skill (so the
  // requester can find students to teach); default 'learn-from' finds
  // people who already TEACH this skill.
  const skillField = mode === 'teach-them' ? 'skillsToLearn.skill' : 'skillsToTeach.skill';

  if (skill) {
    query[skillField] = skill.toLowerCase();
  }
  if (state) {
    query['location.state'] = state;
  }

  const users = await User.find(query).limit(50);

  // Determine, per result, whether the requester already has an accepted swap
  // with that user (to decide whether to expose email).
  const acceptedPairs = await SwapRequest.find({
    status: { $in: ['active', 'scheduled', 'completed'] },
    $or: [{ userA: req.user.id }, { userB: req.user.id }]
  });
  const acceptedWithIds = new Set(
    acceptedPairs.map((s) => (String(s.userA) === req.user.id ? String(s.userB) : String(s.userA)))
  );

  const results = users.map((u) =>
    u.toPublicProfile({ swapAccepted: acceptedWithIds.has(String(u._id)) })
  );

  res.json(results);
};

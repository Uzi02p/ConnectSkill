const SwapRequest = require('../models/SwapRequest');
const User = require('../models/User');
const { findMutualMatches, findOneDirectionalMatches } = require('../utils/matchEngine');

/**
 * Runs the match engine for the current user and upserts SwapRequest documents
 * for any newly-found fits, so both sides can see and act on them. Creates
 * true two-way 'barter' matches where a reciprocal skill exists, and falls back
 * to one-directional 'credit' matches (teach-only or learn-only overlaps) so the
 * platform isn't limited to exact mutual matches.
 */
exports.discoverMatches = async (req, res) => {
  try {
    const results = await findMutualMatches(req.user.id);

    const created = [];
    for (const r of results) {
      const existing = await SwapRequest.findOne({
        $or: [
          { userA: req.user.id, userB: r.candidate._id },
          { userA: r.candidate._id, userB: req.user.id }
        ],
        status: { $in: ['matched', 'active', 'scheduled'] }
      });
      if (existing) continue;

      const swap = await SwapRequest.create({
        userA: req.user.id,
        userB: r.candidate._id,
        skillATeaches: r.offeredByMe,
        skillBTeaches: r.offeredByThem,
        source: 'system_match',
        matchScore: r.score
      });
      created.push(swap);
    }

    const { learnFromThem, teachThem } = await findOneDirectionalMatches(req.user.id);

    for (const r of learnFromThem) {
      const existing = await SwapRequest.findOne({
        type: 'credit',
        creditTeacherId: r.teacherId,
        skillATeaches: r.skill,
        $or: [
          { userA: req.user.id, userB: r.candidate._id },
          { userA: r.candidate._id, userB: req.user.id }
        ],
        status: { $in: ['matched', 'active', 'scheduled'] }
      });
      if (existing) continue;

      const swap = await SwapRequest.create({
        userA: req.user.id,
        userB: r.candidate._id,
        skillATeaches: r.skill,
        type: 'credit',
        creditTeacherId: r.teacherId,
        source: 'system_match'
      });
      created.push(swap);
    }

    for (const r of teachThem) {
      const existing = await SwapRequest.findOne({
        type: 'credit',
        creditTeacherId: r.teacherId,
        skillATeaches: r.skill,
        $or: [
          { userA: req.user.id, userB: r.candidate._id },
          { userA: r.candidate._id, userB: req.user.id }
        ],
        status: { $in: ['matched', 'active', 'scheduled'] }
      });
      if (existing) continue;

      const swap = await SwapRequest.create({
        userA: req.user.id,
        userB: r.candidate._id,
        skillATeaches: r.skill,
        type: 'credit',
        creditTeacherId: r.teacherId,
        source: 'system_match'
      });
      created.push(swap);
    }

    res.json({ newMatches: created.length, matches: created });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
};

/** List all matches (pending + active) visible to the current user */
exports.listMyMatches = async (req, res) => {
  const matches = await SwapRequest.find({
    $or: [{ userA: req.user.id }, { userB: req.user.id }]
  })
    .populate('userA', 'displayName realName location.state avgRating totalRatings anonymousTeaching skillsToTeach skillsToLearn')
    .populate('userB', 'displayName realName location.state avgRating totalRatings anonymousTeaching skillsToTeach skillsToLearn')
    .sort('-createdAt');
  res.json(matches);
};

/**
 * Learner requests to learn a skill directly from a teacher found via search - no
 * reciprocal skill needed. Learner auto-accepts (they initiated); the teacher still
 * has to accept for it to go 'active', reusing the exact same accept/decline/session
 * pipeline as barter matches. The skill field always holds "the skill being taught in
 * this request" - direction is disambiguated by creditTeacherId, not by A/B position.
 */
exports.requestCreditLearning = async (req, res) => {
  const { teacherId, skill } = req.body;
  if (!teacherId || !skill) return res.status(400).json({ error: 'teacherId and skill are required' });
  if (teacherId === req.user.id) return res.status(400).json({ error: "You can't request to learn from yourself" });

  const learner = await User.findById(req.user.id);
  if (!learner) return res.status(404).json({ error: 'User not found' });
  // No balance check here: credits only actually move when the session completes
  // (see completeSession). New users start with 3 free credits, but a hard gate here
  // would still be unnecessary friction - letting balance go negative if someone spends
  // beyond what they've taught back is simpler than blocking requests outright.

  const teacher = await User.findById(teacherId);
  if (!teacher) return res.status(404).json({ error: 'Teacher not found' });

  const existing = await SwapRequest.findOne({
    type: 'credit',
    userA: req.user.id,
    userB: teacherId,
    skillATeaches: skill.toLowerCase(),
    status: { $in: ['matched', 'active', 'scheduled'] }
  });
  if (existing) return res.status(409).json({ error: 'You already have a pending or active request for this' });

  const swap = await SwapRequest.create({
    userA: req.user.id,
    userB: teacherId,
    skillATeaches: skill.toLowerCase(),
    type: 'credit',
    creditTeacherId: teacherId,
    source: 'user_initiated',
    acceptedByA: true
  });

  res.status(201).json(swap);
};

/**
 * Teacher offers to teach a skill directly to a student found via search (reverse of
 * requestCreditLearning) - the teacher initiates and auto-accepts, the student still
 * has to accept for it to go 'active'. creditTeacherId is always the teacher regardless
 * of who initiated, so completeSession's credit transfer works the same either way.
 */
exports.requestCreditTeaching = async (req, res) => {
  const { studentId, skill } = req.body;
  if (!studentId || !skill) return res.status(400).json({ error: 'studentId and skill are required' });
  if (studentId === req.user.id) return res.status(400).json({ error: "You can't request to teach yourself" });

  const student = await User.findById(studentId);
  if (!student) return res.status(404).json({ error: 'Student not found' });

  const existing = await SwapRequest.findOne({
    type: 'credit',
    userA: req.user.id,
    userB: studentId,
    skillATeaches: skill.toLowerCase(),
    status: { $in: ['matched', 'active', 'scheduled'] }
  });
  if (existing) return res.status(409).json({ error: 'You already have a pending or active request for this' });

  const swap = await SwapRequest.create({
    userA: req.user.id,
    userB: studentId,
    skillATeaches: skill.toLowerCase(),
    type: 'credit',
    creditTeacherId: req.user.id,
    source: 'user_initiated',
    acceptedByA: true
  });

  res.status(201).json(swap);
};

/** Either party accepts a proposed match. Becomes 'active' only once BOTH accept. */
exports.acceptMatch = async (req, res) => {
  const swap = await SwapRequest.findById(req.params.id);
  if (!swap) return res.status(404).json({ error: 'Match not found' });

  if (String(swap.userA) === req.user.id) swap.acceptedByA = true;
  else if (String(swap.userB) === req.user.id) swap.acceptedByB = true;
  else return res.status(403).json({ error: 'Not a participant in this match' });

  swap.checkMutualAcceptance();
  await swap.save();
  res.json(swap);
};

/** Either party declines -> match is closed, no penalty to either side. */
exports.declineMatch = async (req, res) => {
  const swap = await SwapRequest.findById(req.params.id);
  if (!swap) return res.status(404).json({ error: 'Match not found' });

  if (![String(swap.userA), String(swap.userB)].includes(req.user.id)) {
    return res.status(403).json({ error: 'Not a participant in this match' });
  }

  swap.status = 'rejected';
  await swap.save();
  res.json(swap);
};

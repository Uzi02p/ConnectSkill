const { v4: uuidv4 } = require('uuid');
const Session = require('../models/Session');
const SwapRequest = require('../models/SwapRequest');
const User = require('../models/User');
const { createReviewPairForSession } = require('../utils/reviewTokens');
const { setPermissions } = require('../sockets/roomPermissions');

exports.scheduleSession = async (req, res) => {
  const { swapRequestId, scheduledAt, durationMinutes } = req.body;

  const swap = await SwapRequest.findById(swapRequestId);
  if (!swap) return res.status(404).json({ error: 'Swap not found' });
  if (swap.status !== 'active') {
    return res.status(400).json({ error: 'Both users must accept the match before scheduling' });
  }

  const session = await Session.create({
    swapRequestId: swap._id,
    participants: [swap.userA, swap.userB],
    scheduledAt,
    durationMinutes: durationMinutes || 60,
    roomId: uuidv4() // internal room id; no external meeting link ever generated/exposed
  });

  swap.status = 'scheduled';
  await swap.save();

  res.status(201).json(session);
};

/** Either participant can mark themselves done; the session only actually flips to
 * completed once BOTH have confirmed. Review links + (for 'credit' swaps) the credit
 * transfer only happen once, at that final mutual-completion moment. */
exports.completeSession = async (req, res) => {
  const session = await Session.findById(req.params.id);
  if (!session) return res.status(404).json({ error: 'Session not found' });
  if (!session.participants.map(String).includes(req.user.id)) {
    return res.status(403).json({ error: 'Not a participant in this session' });
  }

  if (session.completed) {
    return res.json({ session, alreadyCompleted: true });
  }

  if (!session.completedBy.map(String).includes(req.user.id)) {
    session.completedBy.push(req.user.id);
    await session.save();
  }

  const bothConfirmed = session.participants.every((p) => session.completedBy.map(String).includes(String(p)));
  if (!bothConfirmed) {
    return res.json({ session, waitingForOther: true });
  }

  session.completed = true;
  session.completedAt = new Date();
  await session.save();

  const swap = await SwapRequest.findByIdAndUpdate(session.swapRequestId, { status: 'completed' }, { new: true });

  if (swap?.type === 'credit' && swap.creditTeacherId) {
    const teacherId = String(swap.creditTeacherId);
    const learnerId = session.participants.map(String).find((id) => id !== teacherId);
    if (learnerId) {
      await User.findByIdAndUpdate(teacherId, { $inc: { creditScore: 1 } });
      await User.findByIdAndUpdate(learnerId, { $inc: { creditScore: -1 } });
    }
  }

  const [reviewA, reviewB] = await createReviewPairForSession(session);

  res.json({
    session,
    reviewLinks: [
      `/review/${reviewA.reviewToken}`,
      `/review/${reviewB.reviewToken}`
    ]
  });
};

/** Session counts for the current user's profile stats */
exports.getMyStats = async (req, res) => {
  const [totalSessions, completedSessions] = await Promise.all([
    Session.countDocuments({ participants: req.user.id }),
    Session.countDocuments({ participants: req.user.id, completed: true })
  ]);
  res.json({ totalSessions, completedSessions });
};

exports.getSession = async (req, res) => {
  const session = await Session.findById(req.params.id);
  if (!session) return res.status(404).json({ error: 'Session not found' });
  res.json(session);
};

/** Look up the session already scheduled for a swap, so a returning participant can rejoin it */
exports.getSessionBySwap = async (req, res) => {
  const session = await Session.findOne({ swapRequestId: req.params.swapRequestId }).sort('-createdAt');
  if (!session) return res.status(404).json({ error: 'No session scheduled for this match yet' });
  res.json(session);
};

/** Persist the whiteboard scene (autosave + manual Save button both call this) */
exports.updateBoardState = async (req, res) => {
  const session = await Session.findById(req.params.id);
  if (!session) return res.status(404).json({ error: 'Session not found' });
  if (!session.participants.map(String).includes(req.user.id)) {
    return res.status(403).json({ error: 'Not a participant in this session' });
  }

  const { pages, activePageId } = req.body;
  session.boardState = {
    pages,
    activePageId,
    version: (session.boardState?.version || 0) + 1
  };
  await session.save();

  res.json(session.boardState);
};

/** Claim/release the teacher role, and toggle lock/drawing-permission state (teacher-only). */
exports.updateTeacher = async (req, res) => {
  const session = await Session.findById(req.params.id);
  if (!session) return res.status(404).json({ error: 'Session not found' });
  if (!session.participants.map(String).includes(req.user.id)) {
    return res.status(403).json({ error: 'Not a participant in this session' });
  }

  const { action, locked, studentCanDraw } = req.body;

  if (action === 'claim') {
    if (session.teacherId && String(session.teacherId) !== req.user.id) {
      return res.status(409).json({ error: 'Teacher role already claimed' });
    }
    session.teacherId = req.user.id;
  } else if (action === 'release') {
    if (String(session.teacherId) !== req.user.id) {
      return res.status(403).json({ error: 'Only the current teacher can release the role' });
    }
    session.teacherId = null;
    session.locked = false;
    session.studentCanDraw = false;
  } else {
    if (String(session.teacherId) !== req.user.id) {
      return res.status(403).json({ error: 'Only the teacher can change these settings' });
    }
    if (typeof locked === 'boolean') session.locked = locked;
    if (typeof studentCanDraw === 'boolean') session.studentCanDraw = studentCanDraw;
  }

  await session.save();

  const permissions = {
    teacherId: session.teacherId ? String(session.teacherId) : null,
    locked: session.locked,
    studentCanDraw: session.studentCanDraw
  };
  setPermissions(session.roomId, permissions);

  const io = req.app.locals.io;
  if (io) {
    io.to(session.roomId).emit('board:permissions-changed', permissions);
  }

  res.json(session);
};

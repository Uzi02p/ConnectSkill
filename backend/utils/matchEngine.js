const User = require('../models/User');

/**
 * Finds candidate two-way matches for a given user:
 * users who teach something this user wants to learn, AND
 * who want to learn something this user teaches.
 *
 * Returns candidates ranked by a simple match score:
 *   + overlap count
 *   + candidate's avgRating
 *   + priority weighting from skillsToLearn
 */
async function findMutualMatches(userId, { limit = 20 } = {}) {
  const me = await User.findById(userId);
  if (!me) throw new Error('User not found');

  const myTeachSkills = me.skillsToTeach.map((s) => s.skill);
  const myLearnSkills = me.skillsToLearn.map((s) => s.skill);

  if (myTeachSkills.length === 0 || myLearnSkills.length === 0) {
    return []; // need at least one skill on each side to barter
  }

  // Candidates: they teach something I want to learn
  const candidates = await User.find({
    _id: { $ne: me._id },
    'skillsToTeach.skill': { $in: myLearnSkills }
  }).limit(200);

  const scored = [];

  for (const candidate of candidates) {
    const candidateTeaches = candidate.skillsToTeach.map((s) => s.skill);
    const candidateLearns = candidate.skillsToLearn.map((s) => s.skill);

    // What candidate can teach me
    const theyTeachMeWhatIWant = candidateTeaches.filter((s) => myLearnSkills.includes(s));
    // What I can teach them (mutual requirement)
    const iTeachThemWhatTheyWant = myTeachSkills.filter((s) => candidateLearns.includes(s));

    if (theyTeachMeWhatIWant.length === 0 || iTeachThemWhatTheyWant.length === 0) {
      continue; // not a true two-way barter
    }

    const priorityBoost = me.skillsToLearn
      .filter((s) => theyTeachMeWhatIWant.includes(s.skill))
      .reduce((sum, s) => sum + (s.priority || 1), 0);

    const score =
      theyTeachMeWhatIWant.length * 2 +
      iTeachThemWhatTheyWant.length +
      (candidate.avgRating || 0) +
      priorityBoost;

    scored.push({
      candidate,
      offeredByMe: iTeachThemWhatTheyWant[0],
      offeredByThem: theyTeachMeWhatIWant[0],
      score
    });
  }

  scored.sort((a, b) => b.score - a.score);
  return scored.slice(0, limit);
}

/**
 * Finds one-directional (credit-based) candidates for a given user: people who
 * teach something this user wants to learn but who this user has nothing to
 * barter back to (learn-from-them), and separately people who want to learn
 * something this user teaches but who don't teach anything this user wants
 * (teach-them). These don't require a reciprocal skill match, unlike
 * findMutualMatches - that's the whole point of the credit economy.
 */
async function findOneDirectionalMatches(userId, { limit = 20 } = {}) {
  const me = await User.findById(userId);
  if (!me) throw new Error('User not found');

  const myTeachSkills = me.skillsToTeach.map((s) => s.skill);
  const myLearnSkills = me.skillsToLearn.map((s) => s.skill);

  const learnFromThem = [];
  if (myLearnSkills.length > 0) {
    const teachers = await User.find({
      _id: { $ne: me._id },
      'skillsToTeach.skill': { $in: myLearnSkills }
    }).limit(200);

    for (const candidate of teachers) {
      const candidateTeaches = candidate.skillsToTeach.map((s) => s.skill);
      const candidateLearns = candidate.skillsToLearn.map((s) => s.skill);
      const theyTeachMeWhatIWant = candidateTeaches.filter((s) => myLearnSkills.includes(s));
      const iTeachThemWhatTheyWant = myTeachSkills.filter((s) => candidateLearns.includes(s));

      if (theyTeachMeWhatIWant.length === 0 || iTeachThemWhatTheyWant.length > 0) {
        continue; // either no overlap, or it's a true two-way barter (handled elsewhere)
      }

      learnFromThem.push({ candidate, skill: theyTeachMeWhatIWant[0], teacherId: candidate._id });
    }
  }

  const teachThem = [];
  if (myTeachSkills.length > 0) {
    const students = await User.find({
      _id: { $ne: me._id },
      'skillsToLearn.skill': { $in: myTeachSkills }
    }).limit(200);

    for (const candidate of students) {
      const candidateTeaches = candidate.skillsToTeach.map((s) => s.skill);
      const candidateLearns = candidate.skillsToLearn.map((s) => s.skill);
      const iTeachThemWhatTheyWant = myTeachSkills.filter((s) => candidateLearns.includes(s));
      const theyTeachMeWhatIWant = candidateTeaches.filter((s) => myLearnSkills.includes(s));

      if (iTeachThemWhatTheyWant.length === 0 || theyTeachMeWhatIWant.length > 0) {
        continue; // either no overlap, or it's a true two-way barter (handled elsewhere)
      }

      teachThem.push({ candidate, skill: iTeachThemWhatTheyWant[0], teacherId: me._id });
    }
  }

  return {
    learnFromThem: learnFromThem.slice(0, limit),
    teachThem: teachThem.slice(0, limit)
  };
}

module.exports = { findMutualMatches, findOneDirectionalMatches };

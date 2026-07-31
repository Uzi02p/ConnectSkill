const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
const User = require('../models/User');
const { sendMail } = require('../utils/mailer');

const OTP_TTL_MS = 5 * 60 * 1000;
const OTP_RESEND_COOLDOWN_MS = 60 * 1000;
const OTP_MAX_ATTEMPTS = 5;

function signToken(user) {
  return jwt.sign({ id: user._id, role: user.role }, process.env.JWT_SECRET, { expiresIn: '7d' });
}

function generateOtp() {
  return String(Math.floor(100000 + Math.random() * 900000)); // 6-digit numeric
}

exports.register = async (req, res) => {
  try {
    const { displayName, realName, email, password, locationState, skillsToTeach, skillsToLearn } = req.body;

    if (!displayName || !realName || !email || !password) {
      return res.status(400).json({ error: 'displayName, realName, email and password are required' });
    }

    const existing = await User.findOne({ $or: [{ email: email.toLowerCase() }, { displayName }] });
    if (existing) {
      return res.status(409).json({ error: 'Email or username already in use' });
    }

    const passwordHash = await bcrypt.hash(password, 10);

    const user = await User.create({
      displayName,
      realName,
      email,
      passwordHash,
      location: { state: locationState || '' },
      skillsToTeach: skillsToTeach || [],
      skillsToLearn: skillsToLearn || []
    });

    const token = signToken(user);
    res.status(201).json({ token, user });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
};

exports.login = async (req, res) => {
  try {
    const { email, password } = req.body;
    const user = await User.findOne({ email: (email || '').toLowerCase() });
    if (!user) return res.status(401).json({ error: 'Invalid credentials' });

    const match = await bcrypt.compare(password, user.passwordHash);
    if (!match) return res.status(401).json({ error: 'Invalid credentials' });

    const token = signToken(user);
    res.json({ token, user });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
};

/** Sends a 6-digit OTP to the registered email. Always returns a generic
 * success message regardless of whether the email exists, so this endpoint
 * can't be used to enumerate registered accounts. */
exports.requestOtp = async (req, res) => {
  try {
    const email = (req.body.email || '').toLowerCase();
    if (!email) return res.status(400).json({ error: 'Email is required' });

    const genericResponse = { message: 'If that email is registered, a login code has been sent.' };

    const user = await User.findOne({ email }).select('+otpExpiresAt');
    if (!user) return res.json(genericResponse);

    const lastSentAt = user.otpExpiresAt ? user.otpExpiresAt.getTime() - OTP_TTL_MS : 0;
    if (Date.now() - lastSentAt < OTP_RESEND_COOLDOWN_MS) {
      return res.status(429).json({ error: 'Please wait a bit before requesting another code.' });
    }

    const otp = generateOtp();
    user.otpHash = await bcrypt.hash(otp, 10);
    user.otpExpiresAt = new Date(Date.now() + OTP_TTL_MS);
    user.otpAttempts = 0;
    await user.save();

    await sendMail({
      to: user.email,
      subject: 'ConnectSkill Login OTP',
      text: `Your ConnectSkill login OTP is ${otp}. It is valid for 5 minutes. If you didn't request this, you can ignore this email.`
    });

    res.json(genericResponse);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
};

/** Verifies the OTP and logs the user in exactly like password login (same token shape). */
exports.verifyOtp = async (req, res) => {
  try {
    const email = (req.body.email || '').toLowerCase();
    const { otp } = req.body;
    if (!email || !otp) return res.status(400).json({ error: 'Email and code are required' });

    const user = await User.findOne({ email }).select('+otpHash +otpExpiresAt +otpAttempts');
    if (!user || !user.otpHash || !user.otpExpiresAt) {
      return res.status(401).json({ error: 'Invalid or expired code' });
    }

    if (user.otpExpiresAt.getTime() < Date.now()) {
      return res.status(401).json({ error: 'This code has expired. Request a new one.' });
    }

    if (user.otpAttempts >= OTP_MAX_ATTEMPTS) {
      return res.status(429).json({ error: 'Too many attempts. Request a new code.' });
    }

    const match = await bcrypt.compare(otp, user.otpHash);
    if (!match) {
      user.otpAttempts += 1;
      await user.save();
      return res.status(401).json({ error: 'Invalid or expired code' });
    }

    user.otpHash = undefined;
    user.otpExpiresAt = undefined;
    user.otpAttempts = 0;
    await user.save();

    const token = signToken(user);
    res.json({ token, user });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
};

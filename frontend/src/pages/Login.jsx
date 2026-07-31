import React, { useState } from 'react';
import { useNavigate, Link } from 'react-router-dom';
import client from '../api/client';
import Logo from '../components/Logo';

export default function Login() {
  const navigate = useNavigate();
  const [mode, setMode] = useState('password'); // 'password' | 'otp'
  const [otpStep, setOtpStep] = useState('request'); // 'request' | 'verify'

  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [otp, setOtp] = useState('');

  const [error, setError] = useState('');
  const [info, setInfo] = useState('');
  const [sending, setSending] = useState(false);

  const loginWithToken = (token) => {
    localStorage.setItem('token', token);
    navigate('/matches');
  };

  const submitPassword = async (e) => {
    e.preventDefault();
    setError('');
    try {
      const { data } = await client.post('/auth/login', { email, password });
      loginWithToken(data.token);
    } catch (err) {
      setError(err.response?.data?.error || 'Login failed');
    }
  };

  const requestOtp = async (e) => {
    e.preventDefault();
    setError('');
    setInfo('');
    setSending(true);
    try {
      const { data } = await client.post('/auth/otp/request', { email });
      setInfo(data.message || 'If that email is registered, a login code has been sent.');
      setOtpStep('verify');
    } catch (err) {
      setError(err.response?.data?.error || 'Could not send code');
    } finally {
      setSending(false);
    }
  };

  const verifyOtp = async (e) => {
    e.preventDefault();
    setError('');
    try {
      const { data } = await client.post('/auth/otp/verify', { email, otp });
      loginWithToken(data.token);
    } catch (err) {
      setError(err.response?.data?.error || 'Invalid or expired code');
    }
  };

  const switchMode = (next) => {
    setMode(next);
    setOtpStep('request');
    setError('');
    setInfo('');
    setOtp('');
  };

  return (
    <div className="auth-page">
      <div className="auth-card">
        <div className="auth-brand">
          <Logo size={34} />
          <span className="auth-brand-name">ConnectSkill</span>
        </div>
        <h1>Welcome back</h1>
        <p className="auth-subtitle">Log in to keep learning and teaching.</p>

        <div className="auth-mode-toggle">
          <button type="button" className={mode === 'password' ? 'active' : ''} onClick={() => switchMode('password')}>
            🔑 Password
          </button>
          <button type="button" className={mode === 'otp' ? 'active' : ''} onClick={() => switchMode('otp')}>
            ✉️ Email code
          </button>
        </div>

        {mode === 'password' && (
          <form onSubmit={submitPassword}>
            <label>
              Email
              <input type="email" placeholder="you@example.com" value={email} onChange={(e) => setEmail(e.target.value)} required />
            </label>
            <label>
              Password
              <input type="password" placeholder="••••••••" value={password} onChange={(e) => setPassword(e.target.value)} required />
            </label>
            {error && <p className="error">{error}</p>}
            <button type="submit">Log in</button>
          </form>
        )}

        {mode === 'otp' && otpStep === 'request' && (
          <form onSubmit={requestOtp}>
            <label>
              Email
              <input type="email" placeholder="you@example.com" value={email} onChange={(e) => setEmail(e.target.value)} required />
            </label>
            {error && <p className="error">{error}</p>}
            <button type="submit" disabled={sending}>{sending ? 'Sending...' : '✉️ Send login code'}</button>
          </form>
        )}

        {mode === 'otp' && otpStep === 'verify' && (
          <form onSubmit={verifyOtp}>
            {info && <p className="hint">{info}</p>}
            <label>
              6-digit code
              <input
                type="text"
                inputMode="numeric"
                maxLength={6}
                placeholder="123456"
                value={otp}
                onChange={(e) => setOtp(e.target.value.replace(/\D/g, ''))}
                required
                autoFocus
              />
            </label>
            {error && <p className="error">{error}</p>}
            <button type="submit">Verify & log in</button>
            <div className="auth-otp-links">
              <button type="button" className="link-toggle" onClick={() => setOtpStep('request')}>Change email</button>
              <button type="button" className="link-toggle" onClick={requestOtp} disabled={sending}>
                {sending ? 'Sending...' : 'Resend code'}
              </button>
            </div>
          </form>
        )}

        <p className="auth-switch">
          Don't have an account? <Link to="/register">Sign up</Link>
        </p>
      </div>
    </div>
  );
}

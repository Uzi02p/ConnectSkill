import React, { useState } from 'react';
import { useNavigate, Link } from 'react-router-dom';
import client from '../api/client';
import Logo from '../components/Logo';

export default function Register() {
  const navigate = useNavigate();
  const [form, setForm] = useState({
    displayName: '',
    realName: '',
    email: '',
    password: '',
    locationState: ''
  });
  const [error, setError] = useState('');

  const update = (field) => (e) => setForm({ ...form, [field]: e.target.value });

  const submit = async (e) => {
    e.preventDefault();
    setError('');
    try {
      const { data } = await client.post('/auth/register', form);
      localStorage.setItem('token', data.token);
      navigate('/profile');
    } catch (err) {
      setError(err.response?.data?.error || 'Registration failed');
    }
  };

  return (
    <div className="auth-page">
      <div className="auth-card">
        <div className="auth-brand">
          <Logo size={34} />
          <span className="auth-brand-name">ConnectSkill</span>
        </div>
        <h1>Create your account</h1>
        <p className="hint">
          Your username, real name, and state will always be visible to other users.
          Your exact location is never shown, and your email stays hidden until a swap is accepted.
        </p>
        <form onSubmit={submit}>
          <label>
            Username (always visible)
            <input value={form.displayName} onChange={update('displayName')} required />
          </label>
          <label>
            Real name (always visible)
            <input value={form.realName} onChange={update('realName')} required />
          </label>
          <label>
            State / region (always visible)
            <input value={form.locationState} onChange={update('locationState')} />
          </label>
          <label>
            Email (private until a swap is accepted)
            <input type="email" value={form.email} onChange={update('email')} required />
          </label>
          <label>
            Password
            <input type="password" value={form.password} onChange={update('password')} required />
          </label>
          {error && <p className="error">{error}</p>}
          <button type="submit">Sign up</button>
        </form>
        <p className="auth-switch">
          Already have an account? <Link to="/login">Log in</Link>
        </p>
      </div>
    </div>
  );
}

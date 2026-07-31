import React, { useEffect, useState } from 'react';
import { BrowserRouter, Routes, Route, Link, NavLink, Navigate, useNavigate } from 'react-router-dom';

import Logo from './components/Logo';
import Register from './pages/Register';
import Login from './pages/Login';
import Profile from './pages/Profile';
import Search from './pages/Search';
import Matches from './pages/Matches';
import SessionRoom from './pages/SessionRoom';
import ReviewForm from './pages/ReviewForm';
import VolunteerVerify from './pages/VolunteerVerify';
import AdminVolunteers from './pages/AdminVolunteers';

function isAuthed() {
  return !!localStorage.getItem('token');
}

function PrivateRoute({ children }) {
  return isAuthed() ? children : <Navigate to="/login" replace />;
}

function useTheme() {
  const [theme, setTheme] = useState(() => localStorage.getItem('theme') || 'light');

  useEffect(() => {
    document.documentElement.setAttribute('data-theme', theme);
    localStorage.setItem('theme', theme);
  }, [theme]);

  return [theme, () => setTheme((t) => (t === 'dark' ? 'light' : 'dark'))];
}

function NavBar() {
  const navigate = useNavigate();
  const authed = isAuthed();
  const [theme, toggleTheme] = useTheme();
  const [menuOpen, setMenuOpen] = useState(false);

  const logout = () => {
    localStorage.removeItem('token');
    navigate('/login');
  };

  return (
    <nav className="navbar">
      <Link to={authed ? '/matches' : '/login'} className="nav-brand">
        <Logo size={28} />
        ConnectSkill
      </Link>
      <button
        className="nav-menu-toggle"
        aria-label={menuOpen ? 'Close menu' : 'Open menu'}
        aria-expanded={menuOpen}
        onClick={() => setMenuOpen((v) => !v)}
      >
        <span />
        <span />
        <span />
      </button>
      <div className={`nav-links${menuOpen ? ' open' : ''}`}>
        {authed && <>
          <NavLink to="/search" onClick={() => setMenuOpen(false)} className={({ isActive }) => (isActive ? 'active' : undefined)}>Search</NavLink>
          <NavLink to="/matches" onClick={() => setMenuOpen(false)} className={({ isActive }) => (isActive ? 'active' : undefined)}>Matches</NavLink>
          <NavLink to="/profile" onClick={() => setMenuOpen(false)} className={({ isActive }) => (isActive ? 'active' : undefined)}>Profile</NavLink>
          <NavLink to="/volunteer" onClick={() => setMenuOpen(false)} className={({ isActive }) => (isActive ? 'active' : undefined)}>Teach for good</NavLink>
          <button className="nav-logout" onClick={logout}>Log out</button>
        </>}
        {!authed && <>
          <Link to="/login" onClick={() => setMenuOpen(false)}>Log in</Link>
          <Link to="/register" className="nav-register" onClick={() => setMenuOpen(false)}>Sign up</Link>
        </>}
        <button
          className="theme-toggle"
          onClick={toggleTheme}
          aria-label={theme === 'dark' ? 'Switch to light mode' : 'Switch to dark mode'}
          title={theme === 'dark' ? 'Switch to light mode' : 'Switch to dark mode'}
        >
          {theme === 'dark' ? '☀️' : '🌙'}
        </button>
      </div>
    </nav>
  );
}

export default function App() {
  return (
    <BrowserRouter>
      <NavBar />

      <main className="content">
        <Routes>
          <Route path="/register" element={<Register />} />
          <Route path="/login" element={<Login />} />
          {/* Public - accessed only via emailed token link, no auth required */}
          <Route path="/review/:token" element={<ReviewForm />} />

          <Route path="/profile" element={<PrivateRoute><Profile /></PrivateRoute>} />
          <Route path="/search" element={<PrivateRoute><Search /></PrivateRoute>} />
          <Route path="/matches" element={<PrivateRoute><Matches /></PrivateRoute>} />
          <Route path="/sessions/:id" element={<PrivateRoute><SessionRoom /></PrivateRoute>} />
          <Route path="/volunteer" element={<PrivateRoute><VolunteerVerify /></PrivateRoute>} />
          <Route path="/admin/volunteers" element={<PrivateRoute><AdminVolunteers /></PrivateRoute>} />

          <Route path="*" element={<Navigate to={isAuthed() ? '/matches' : '/login'} replace />} />
        </Routes>
      </main>
    </BrowserRouter>
  );
}


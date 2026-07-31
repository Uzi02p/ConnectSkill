# ConnectSkill — MERN Skill-Barter Platform

A platform where users teach each other skills instead of paying — plus a
verified social-good wing for teaching children/youth for free.

## Structure

```
skillswap/
  backend/    Express + MongoDB + Socket.io API
  frontend/   React app (CRA) — profile, search, matching, smart board, reviews
```

## What's implemented

- **Auth**: register/login (JWT). Username, real name, and state are always
  public; exact/precise location is stored but never returned by the API;
  email is hidden until a swap between two users is accepted.
- **Profiles**: skills-to-teach / skills-to-learn, anonymous-teaching toggle.
- **Matching**: `matchEngine.js` finds two-way mutual fits (I teach what you
  want to learn, and you teach what I want to learn) and creates a proposed
  `SwapRequest`. Both users see it and must independently accept before it
  becomes active — a single decline or timeout closes it with no penalty.
- **Sessions + Smart Board**: scheduling a session generates an internal
  `roomId` only — no external meeting link is ever created or shown. The
  `SmartBoard` component gives brush, marker, eraser, shapes, colors, and a
  browser panel, synced live over Socket.io. Video/camera handling is a
  separate concern that must respect `anonymousTeaching`.
- **Reviews**: on session completion, two single-use tokenized review links
  are generated (`Review.reviewToken`), valid for **15 days**, after which a
  daily cron job (`reviewTokens.js`) marks them expired. Comments are part of
  the review.
- **Social-good / volunteer wing**: volunteers submit proof of expertise
  (profession / certification / exam result); an admin must approve before
  they can be listed as a charity teacher.

## Not implemented yet (flagged intentionally)

- **In-board browser proxy** (`/api/board/browse`): the frontend calls this
  endpoint but it isn't implemented server-side. You'll need a proper
  server-side fetch-and-rewrite proxy (or a whitelist of embeddable sites) —
  arbitrary iframe embedding of third-party sites is blocked by
  X-Frame-Options/CSP on many sites and has security implications that are
  worth a deliberate design pass.
- **File upload storage** for volunteer verification docs — currently takes a
  `fileRef` string; wire this up to S3/Cloudinary/etc. and generate signed,
  access-controlled URLs.
- **Video/audio** for sessions — not included; pick a WebRTC SDK and gate the
  video stream behind `anonymousTeaching`.
- **Email delivery** of review links and match notifications — the token
  generation exists; wire up nodemailer (already a dependency) or a
  transactional email service.
- **Safeguarding controls for minors** in the charity wing (e.g. routing
  contact through a guardian/institution) — flagged in the plan, not yet
  built into the data model or routes.

## Running locally

### Backend
```
cd backend
cp .env.example .env   # fill in MONGO_URI, JWT_SECRET, etc.
npm install
npm run dev
```

### Frontend
```
cd frontend
npm install
npm start
```

The frontend expects the API at `http://localhost:5000/api` and the socket
server at `http://localhost:5000` by default (override with
`REACT_APP_API_URL` / `REACT_APP_SOCKET_URL`).

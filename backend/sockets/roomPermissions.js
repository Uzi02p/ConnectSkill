/**
 * In-memory cache of each room's teacher/lock state, shared between the
 * whiteboard socket handler (reads it on every board:op, so it can't afford a
 * DB round-trip per drawing event) and sessionController.updateTeacher
 * (writes it whenever the REST endpoint changes teacher/lock/studentCanDraw).
 * Single-process app, so a plain Map is sufficient - no need for Redis etc.
 */
const cache = new Map();

function getPermissions(roomId) {
  return cache.get(roomId) || null;
}

function setPermissions(roomId, perms) {
  cache.set(roomId, perms);
}

module.exports = { getPermissions, setPermissions };

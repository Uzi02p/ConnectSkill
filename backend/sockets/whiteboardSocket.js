const Session = require('../models/Session');
const { getPermissions, setPermissions } = require('./roomPermissions');

const OPEN_PERMISSIONS = { teacherId: null, locked: false, studentCanDraw: false };

/**
 * Real-time smart-board sync.
 *
 * Design notes:
 * - Board state is object-level ("board:op" per Fabric.js object add/modify/remove),
 *   not raw pixel strokes. Ops are relayed verbatim to the room - the server never
 *   interprets drawing content, it only enforces the teacher lock (below).
 * - On join, the server loads Session.boardState from Mongo and sends it directly
 *   to the joining socket via "board:full-state" (not relayed from the peer), so a
 *   solo participant still gets the persisted board, and a late joiner doesn't need
 *   the other side to be online.
 * - Lock enforcement: a locked room only accepts ops from the teacher (or from a
 *   student when studentCanDraw is true). This is enforced here server-side (not
 *   just client UI) since a student could otherwise bypass the lock by emitting
 *   socket events directly. Permission state is cached in-memory per room (see
 *   roomPermissions.js) so this check never needs a DB read on the hot drawing path.
 * - "roomId" is the Session.roomId - an internal id. No external meeting link
 *   is ever generated or displayed to the client.
 */
function registerWhiteboardHandlers(io) {
  io.on('connection', (socket) => {
    socket.on('whiteboard:join', async ({ roomId, userId, anonymousTeaching }) => {
      socket.join(roomId);
      socket.data.roomId = roomId;
      socket.data.userId = userId;

      socket.to(roomId).emit('whiteboard:participant-joined', {
        userId,
        anonymousTeaching: !!anonymousTeaching
      });

      let permissions = getPermissions(roomId);
      let boardState = null;
      try {
        const session = await Session.findOne({ roomId });
        if (session) {
          permissions = {
            teacherId: session.teacherId ? String(session.teacherId) : null,
            locked: session.locked,
            studentCanDraw: session.studentCanDraw
          };
          setPermissions(roomId, permissions);
          boardState = session.boardState || null;
        }
      } catch (err) {
        console.error('Failed to load session for whiteboard:join', err);
      }

      socket.emit('board:full-state', {
        pages: boardState?.pages || [],
        activePageId: boardState?.activePageId || null,
        version: boardState?.version || 0
      });
      socket.emit('board:permissions-changed', permissions || OPEN_PERMISSIONS);
    });

    // Object-level whiteboard ops: { pageId, op: 'add'|'modify'|'remove'|'clear'|'clear-all', objectId, authorId, data }
    socket.on('board:op', (payload) => {
      const { roomId, userId } = socket.data;
      if (!roomId) return;

      const permissions = getPermissions(roomId) || OPEN_PERMISSIONS;
      const isTeacher = permissions.teacherId && permissions.teacherId === userId;
      if (permissions.locked && !isTeacher && !permissions.studentCanDraw) return;

      socket.to(roomId).emit('board:op', payload);
    });

    // Only a *claimed* teacher's page navigation forces the peer to follow. With no
    // teacher claimed, both participants browse pages independently (no forcing).
    socket.on('board:follow-page', ({ pageId }) => {
      const { roomId, userId } = socket.data;
      if (!roomId) return;

      const permissions = getPermissions(roomId) || OPEN_PERMISSIONS;
      if (!permissions.teacherId || permissions.teacherId !== userId) return;

      socket.to(roomId).emit('board:follow-page', { pageId });
    });

    // Embedded browser panel: only page-navigation *events* are broadcast so both
    // sides stay in sync on which page is being shown; actual page fetching goes
    // through a server-side proxy endpoint (see /api/board/browse), never a raw
    // client-side iframe of an arbitrary URL.
    socket.on('whiteboard:browser-nav', ({ url }) => {
      const { roomId } = socket.data;
      if (!roomId) return;
      socket.to(roomId).emit('whiteboard:browser-nav', { url });
    });

    // A PDF was uploaded and saved: tells the peer to re-fetch the session so it
    // picks up the newly-persisted pages, rather than streaming rasters over the socket.
    socket.on('pdf:doc-added', () => {
      const { roomId } = socket.data;
      if (!roomId) return;
      socket.to(roomId).emit('pdf:doc-added');
    });

    socket.on('whiteboard:cursor', (payload) => {
      const { roomId } = socket.data;
      if (!roomId) return;
      socket.to(roomId).emit('whiteboard:cursor', payload);
    });

    socket.on('disconnect', () => {
      const { roomId, userId } = socket.data;
      if (roomId) {
        socket.to(roomId).emit('whiteboard:participant-left', { userId });
      }
    });
  });
}

module.exports = registerWhiteboardHandlers;

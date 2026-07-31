/**
 * WebRTC signaling relay for screen sharing.
 *
 * Reuses the same socket connection/room established by whiteboardSocket.js's
 * "whiteboard:join" handler (socket.data.roomId) - the client only ever opens
 * one Socket.io connection per session, so no separate join event is needed
 * here. This module only relays opaque signaling payloads between the two
 * participants in a room; it never inspects or stores media itself.
 */
function registerScreenShareHandlers(io) {
  io.on('connection', (socket) => {
    socket.on('screenshare:start', () => {
      const { roomId, userId } = socket.data;
      if (!roomId) return;
      socket.to(roomId).emit('screenshare:start', { userId });
    });

    socket.on('screenshare:signal', ({ data }) => {
      const { roomId } = socket.data;
      if (!roomId) return;
      socket.to(roomId).emit('screenshare:signal', { data });
    });

    socket.on('screenshare:stop', () => {
      const { roomId, userId } = socket.data;
      if (!roomId) return;
      socket.to(roomId).emit('screenshare:stop', { userId });
    });

    // Voice call: manual join/leave, bidirectional audio. Same relay-only pattern
    // as screen share above - the server never inspects media, just forwards
    // signaling. "voice:join" carries the sender's userId so the receiving client
    // can deterministically pick which side initiates the peer connection.
    socket.on('voice:join', ({ userId: fromUserId }) => {
      const { roomId } = socket.data;
      if (!roomId) return;
      socket.to(roomId).emit('voice:join', { userId: fromUserId });
    });

    socket.on('voice:signal', ({ data }) => {
      const { roomId } = socket.data;
      if (!roomId) return;
      socket.to(roomId).emit('voice:signal', { data });
    });

    socket.on('voice:leave', () => {
      const { roomId, userId } = socket.data;
      if (!roomId) return;
      socket.to(roomId).emit('voice:leave', { userId });
    });
  });
}

module.exports = registerScreenShareHandlers;

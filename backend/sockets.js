import { Server } from 'socket.io';
import jwt from 'jsonwebtoken';
import { isValidObjectId } from 'mongoose';
import { Room, User } from './models.js';
import { claim } from './devices.js';

export function attachSockets(server, app, { secret, origin }) {
  const io = new Server(server, { cors: { origin }, maxHttpBufferSize: 10000 });
  app.locals.io = io;
  io.use(async (socket, next) => {
    try {
      const { sub, sid } = jwt.verify(socket.handshake.auth?.token, secret);
      if (!sid || !await User.exists({ _id: sub, sids: sid })) throw new Error();
      Object.assign(socket.data, { userId: sub, sid });
      next();
    } catch { next(new Error('Sign in required')); }
  });
  const isMember = (roomId, userId) => isValidObjectId(roomId) && Room.exists({ _id: roomId, members: userId });

  io.on('connection', socket => {
    const { userId, sid } = socket.data;
    socket.join(`account:${userId}`);
    let last = 0;
    socket.on('room:join', async (roomId, reply) => {
      try {
        const room = await isMember(roomId, userId) && await Room.findById(roomId);
        if (!room) return reply?.({ error: 'Not a member' });
        socket.data.roomId = roomId;
        socket.data.name = (await User.findById(userId, 'name'))?.name;
        socket.join([`room:${roomId}`, `user:${roomId}:${userId}`]);
        if (room.hostId.equals(userId)) socket.join(`host:${roomId}`);
        socket.data.joinedAt = Date.now();
        if (room.status === 'live') await claim(io, userId, sid); // entering a live session takes over
        reply?.({ ok: true });
      } catch (e) { console.error(e); reply?.({ error: 'Could not join' }); }
    });
    socket.on('chat:message', async text => {
      try {
        const { roomId, name } = socket.data;
        if (typeof text !== 'string' || !text.trim() || Date.now() - last < 500) return;
        last = Date.now();
        if (!await isMember(roomId, userId)) return; // they may have left
        io.to(`room:${roomId}`).emit('chat:message', { name, text: text.trim().slice(0, 500), at: new Date().toISOString() });
      } catch (e) { console.error(e); }
    });
  });
  return io;
}

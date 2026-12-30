import { User } from './models.js';

// One device during a live session: keep this sign-in and end all the user's others.
export async function claim(io, userId, sid) {
  const kept = await User.updateOne({ _id: userId, sids: sid }, { $set: { sids: [sid] } });
  if (!kept.matchedCount || !io) return;
  for (const s of await io.in(`account:${userId}`).fetchSockets()) {
    if (s.data.sid !== sid) { s.emit('logged-out'); s.disconnect(true); }
  }
}

// At the start, the host keeps the starting device; others keep the one that entered the room last.
export async function claimForRoom(io, roomId, hostId, hostSid) {
  const latest = new Map([[hostId, { sid: hostSid }]]);
  const sockets = io ? await io.in(`room:${roomId}`).fetchSockets() : [];
  for (const { data } of sockets) {
    if (data.userId !== hostId && !(latest.get(data.userId)?.joinedAt > data.joinedAt)) latest.set(data.userId, data);
  }
  await Promise.all([...latest].map(([userId, d]) => claim(io, userId, d.sid)));
}

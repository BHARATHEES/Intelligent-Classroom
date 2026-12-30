import express from 'express';
import cors from 'cors';
import { AccessToken, RoomServiceClient } from 'livekit-server-sdk';
import jwt from 'jsonwebtoken';
import bcrypt from 'bcryptjs';
import { claimForRoom } from './devices.js';
import { randomBytes, randomUUID } from 'node:crypto';
import { rateLimit } from 'express-rate-limit';
import { isValidObjectId } from 'mongoose';
import { User, Room, Consent, Observation, Alert, Report, UserSettings, RETENTION_DAYS } from './models.js';
import { raiseAlerts, generateReports } from './reports.js';

const EXPRESSIONS = [undefined, null, 'neutral', 'happy', 'sad', 'angry', 'fearful', 'disgusted', 'surprised'];
const GESTURES = ['hand_raised', 'Closed_Fist', 'Open_Palm', 'Pointing_Up', 'Thumb_Down', 'Thumb_Up', 'Victory', 'ILoveYou', 'wave', 'nod', 'head_shake'];
const fail = (res, code, error) => res.status(code).json({ error });

export function createApp({ verifyGoogle, secret, origin, livekit }) {
  const app = express();
  app.use(cors({ origin }), express.json({ limit: '100kb' }));
  const api = express.Router();
  app.use('/api/v1', api);

  api.post('/auth/google', async (req, res) => {
    let p;
    try { p = await verifyGoogle(req.body?.credential); } catch { return fail(res, 401, 'Google sign-in failed'); }
    const sid = randomUUID(); // identifies this sign-in (one per device)
    const user = await User.findOneAndUpdate({ googleId: p.sub },
      { $set: { email: p.email, name: p.name, picture: p.picture }, $push: { sids: { $each: [sid], $slice: -10 } } },
      { upsert: true, returnDocument: 'after' });
    res.json({ token: jwt.sign({ sub: user.id, sid }, secret, { expiresIn: '8h' }), user: { id: user.id, name: user.name } });
  });

  api.use(async (req, res, next) => {
    try { ({ sub: req.userId, sid: req.sid } = jwt.verify(req.headers.authorization?.split(' ')[1], secret)); }
    catch { return fail(res, 401, 'Sign in required'); }
    req.sid && await User.exists({ _id: req.userId, sids: req.sid }) ? next() : fail(res, 401, 'You were signed out. Please sign in again.');
  });
  api.get('/auth/me', async (req, res) => res.json(await User.findById(req.userId, 'name email')));

  api.get('/users/me', async (req, res) => {
    const [user, created, joined, attended] = await Promise.all([
      User.findById(req.userId, 'name email picture institution course createdAt'),
      Room.countDocuments({ hostId: req.userId }),
      Room.countDocuments({ members: req.userId, hostId: { $ne: req.userId } }),
      Report.countDocuments({ userId: req.userId })]);
    res.json({ user, stats: { created, joined, attended } });
  });
  api.patch('/users/me', async (req, res) => {
    const { institution = '', course = '' } = req.body ?? {};
    if ([institution, course].some(v => typeof v !== 'string' || v.length > 100)) return fail(res, 400, 'Up to 100 characters');
    await User.updateOne({ _id: req.userId }, { institution, course });
    res.json({ institution, course });
  });
  api.delete('/users/me', async (req, res) => {
    const mine = { userId: req.userId };
    await Promise.all([Observation, Consent, Alert, Report, UserSettings].map(M => M.deleteMany(mine)));
    await Room.deleteMany({ hostId: req.userId, status: 'waiting' });
    await Room.updateMany({ hostId: req.userId, status: 'live' }, { status: 'ended', endedAt: new Date() });
    await Room.updateMany({ members: req.userId }, { $pull: { members: req.userId } });
    await User.deleteOne({ _id: req.userId });
    req.app.locals.io?.in(`user:${req.room.id}:${req.userId}`).socketsLeave([`room:${req.room.id}`, `user:${req.room.id}:${req.userId}`]);
    res.sendStatus(204);
  });
  const settings = (userId, change = {}) => UserSettings.findOneAndUpdate({ userId }, change,
    { upsert: true, returnDocument: 'after', runValidators: true, setDefaultsOnInsert: true });
  api.get('/settings', async (req, res) => res.json(await settings(req.userId)));
  api.patch('/settings', async (req, res) => {
    const { theme, videoQuality, aiEnabled } = req.body ?? {};
    const change = Object.fromEntries(Object.entries({ theme, videoQuality, aiEnabled }).filter(([, v]) => v !== undefined));
    try { res.json(await settings(req.userId, change)); } catch { fail(res, 400, 'Invalid setting'); }
  });

  api.get('/dashboard', async (req, res) => {
    const [user, rooms] = await Promise.all([User.findById(req.userId, 'name email'),
      Room.find({ members: req.userId }).sort({ createdAt: -1 }).limit(50)]);
    res.json({ user, rooms: rooms.map(r => ({ id: r.id, status: r.status, createdAt: r.createdAt, isHost: r.hostId.equals(req.userId) })) });
  });

  api.post('/rooms', async (req, res) => {
    const passcode = randomBytes(6).toString('base64url');
    const room = await Room.create({ hostId: req.userId, members: [req.userId], passcodeHash: await bcrypt.hash(passcode, 10) });
    res.status(201).json({ roomId: room.id, passcode });
  });

  api.param('roomId', async (req, res, next, roomId) => {
    req.room = isValidObjectId(roomId) ? await Room.findById(roomId) : null;
    req.room ? next() : fail(res, 404, 'Room not found');
  });
  const member = (req, res, next) => req.room.members.some(m => m.equals(req.userId)) ? next() : fail(res, 403, 'Not a member');
  const host = (req, res, next) => req.room.hostId.equals(req.userId) ? next() : fail(res, 403, 'Host only');

  api.post('/rooms/:roomId/join', rateLimit({ windowMs: 60000, limit: 20, keyGenerator: r => r.userId }), async (req, res) => {
    if (!await bcrypt.compare(String(req.body?.passcode), req.room.passcodeHash)) return fail(res, 403, 'Wrong passcode');
    // One atomic update, so simultaneous joins cannot exceed 10.
    const joined = await Room.findOneAndUpdate(
      { _id: req.room.id, status: { $ne: 'ended' }, members: { $ne: req.userId }, 'members.9': { $exists: false } },
      { $push: { members: req.userId } });
    joined ? res.json({ roomId: req.room.id }) : fail(res, 409, 'Room full, ended, or already joined');
  });
  api.get('/rooms/:roomId', member, (req, res) =>
    res.json({ status: req.room.status, isHost: req.room.hostId.equals(req.userId), count: req.room.members.length }));
  api.post('/rooms/:roomId/media-token', member, async (req, res) => {
    if (!livekit?.url || !livekit.key || !livekit.secret) return fail(res, 503, 'Live video is not configured');
    if (req.room.status === 'ended') return fail(res, 409, 'Session has ended');
    const user = await User.findById(req.userId);
    const token = new AccessToken(livekit.key, livekit.secret, { identity: req.userId, name: user.name, ttl: '10m' });
    token.addGrant({ roomJoin: true, room: req.room.id });
    res.json({ url: livekit.url, token: await token.toJwt() });
  });
  api.get('/rooms/:roomId/participants', member, async (req, res) =>
    res.json(await User.find({ _id: req.room.members }, 'name')));
  api.post('/rooms/:roomId/leave', member, async (req, res) => {
    if (req.room.hostId.equals(req.userId)) return fail(res, 409, 'Host must end the room');
    await Room.updateOne({ _id: req.room.id }, { $pull: { members: req.userId } });
    res.sendStatus(204);
  });
  for (const [path, from, to] of [['start', 'waiting', 'live'], ['end', 'live', 'ended']]) {
    api.post(`/rooms/:roomId/${path}`, host, async (req, res) => {
      const r = await Room.updateOne({ _id: req.room.id, status: from }, { status: to, [`${path}edAt`]: new Date() });
      if (r.modifiedCount && to === 'live') await claimForRoom(req.app.locals.io, req.room.id, req.userId, req.sid);
      if (r.modifiedCount && to === 'ended') await generateReports(req.room.id);
      if (r.modifiedCount && to === 'ended' && livekit?.url) {
        // Disconnects everyone from the call. Failure here must not undo the ended session.
        new RoomServiceClient(livekit.url.replace(/^ws/, 'http'), livekit.key, livekit.secret)
          .deleteRoom(req.room.id).catch(e => console.warn('LiveKit cleanup:', e.message));
      }
      if (r.modifiedCount) req.app.locals.io?.to(`room:${req.room.id}`).emit('session:changed');
      r.modifiedCount ? res.json({ status: to }) : fail(res, 409, `Room is not ${from}`);
    });
  }
  api.put('/rooms/:roomId/consent', member, async (req, res) => {
    const granted = req.body?.granted === true;
    await Consent.updateOne({ roomId: req.room.id, userId: req.userId },
      { granted, version: '1', [granted ? 'grantedAt' : 'withdrawnAt']: new Date() }, { upsert: true });
    res.json({ granted });
  });
  api.post('/rooms/:roomId/observations', member, async (req, res) => {
    if (req.room.status !== 'live') return fail(res, 409, 'Session is not live');
    if (!await Consent.exists({ roomId: req.room.id, userId: req.userId, granted: true })) return fail(res, 403, 'No AI consent');
    const list = req.body?.observations;
    const valid = o => o && Math.abs(Date.now() - Date.parse(o.timestamp)) < 86400000
      && [undefined, true].includes(o.cameraOff) && typeof o.faceDetected !== 'object'
      && EXPRESSIONS.includes(o.expression)
      && (o.expressionConfidence === undefined || (typeof o.expressionConfidence === 'number' && o.expressionConfidence >= 0 && o.expressionConfidence <= 1))
      && (o.gestures === undefined || (Array.isArray(o.gestures) && o.gestures.length <= 5 && o.gestures.every(g => GESTURES.includes(g))))
      && ['completed', 'failed'].includes(o.analysisStatus)
      && [undefined, 'forward', 'left', 'right', 'up', 'down'].includes(o.headPose?.direction);
    if (!Array.isArray(list) || !list.length || list.length > 100 || !list.every(valid)) return fail(res, 400, 'Invalid observations');
    // Upsert on the unique key, so retried batches are not stored twice.
    const result = await Observation.bulkWrite(list.map(o => {
      const key = { roomId: req.room._id, userId: req.userId, timestamp: new Date(o.timestamp) };
      return { updateOne: { filter: key, upsert: true, update: { $setOnInsert: {
        faceDetected: o.faceDetected === true, direction: o.headPose?.direction, analysisStatus: o.analysisStatus, cameraOff: o.cameraOff,
        expression: o.expression, expressionConfidence: o.expressionConfidence, gestures: o.gestures } } } };
    }));
    const found = await raiseAlerts(req.room.id, req.userId, Object.keys(result.upsertedIds).map(i => list[i]));
    if (found.length) req.app.locals.io?.to([`host:${req.room.id}`, `user:${req.room.id}:${req.userId}`]).emit('alert:created');
    res.status(201).json({ stored: result.upsertedCount });
  });

  // Participants see their own alerts; the host sees the room's live alerts.
  api.get('/rooms/:roomId/alerts', member, async (req, res) => {
    const own = req.room.hostId.equals(req.userId) ? {} : { userId: req.userId };
    const alerts = await Alert.find({ roomId: req.room.id, ...own }).sort({ timestamp: -1 }).limit(100).lean();
    const users = await User.find({ _id: alerts.map(a => a.userId) }, 'name');
    res.json(alerts.map(a => ({ ...a, name: users.find(u => u._id.equals(a.userId))?.name })));
  });
  // Live view for the host. No individual engagement scores, and nothing without consent.
  api.get('/rooms/:roomId/monitor', host, async (req, res) => {
    const users = await User.find({ _id: req.room.members }, 'name');
    res.json(await Promise.all(users.map(async u => {
      const key = { roomId: req.room._id, userId: u._id };
      const row = { userId: u.id, name: u.name, alertCount: await Alert.countDocuments(key) };
      if (!await Consent.exists({ ...key, granted: true })) return { ...row, status: 'no_consent' };
      const o = await Observation.findOne(key).sort({ timestamp: -1 }).lean();
      // Freshness uses the server's insert time, so a participant's clock does not matter.
      if (!o || Date.now() - o._id.getTimestamp() > 15000) return { ...row, status: 'no_recent_data' };
      if (o.analysisStatus !== 'completed') return { ...row, status: 'unavailable', cameraOff: o.cameraOff };
      return { ...row, status: 'active', faceDetected: o.faceDetected, direction: o.direction,
        expression: o.expression, gestures: o.gestures };
    })));
  });
  const sendReport = async (req, res, userId) => {
    if (req.room.status !== 'ended') return fail(res, 409, 'Session has not ended');
    // Never rebuild a report from data that has already expired.
    if (Date.now() - req.room.endedAt > RETENTION_DAYS * 86400000) return fail(res, 410, `Reports are removed after ${RETENTION_DAYS} days`);
    const find = () => Report.findOne({ roomId: req.room.id, userId });
    let report = await find();
    if (!report) { await generateReports(req.room.id); report = await find(); }
    if (!report) return fail(res, 404, 'No report for you');
    const [host, person] = await Promise.all([User.findById(req.room.hostId, 'name'), userId && User.findById(userId, 'name')]);
    res.json({ ...report.data, meta: { host: host?.name, name: person?.name, startedAt: req.room.startedAt } });
  };
  api.get('/reports/rooms/:roomId/me', (req, res) => sendReport(req, res, req.userId));
  api.get('/reports/rooms/:roomId/overall', host, (req, res) => sendReport(req, res, null));

  app.use((err, req, res, next) => { console.error(err); fail(res, err.status ?? 500, 'Request failed'); });
  return app;
}

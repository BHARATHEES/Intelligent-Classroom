import test from 'node:test';
import assert from 'node:assert';
import mongoose from 'mongoose';
import { createApp } from './app.js';

test('room, capacity, permission, consent and storage rules', async () => {
  await mongoose.connect(process.env.TEST_URI ?? 'mongodb://127.0.0.1:27017/test');
  await mongoose.connection.dropDatabase();
  await Promise.all(Object.values(mongoose.models).map(m => m.init()));
  const server = createApp({ secret: 's', livekit: { url: 'ws://127.0.0.1:1', key: 'k', secret: 'x'.repeat(32) }, verifyGoogle: async c => ({ sub: c, name: c }) }).listen(0);
  const call = async (method, path, token, body) => {
    const r = await fetch(`http://127.0.0.1:${server.address().port}/api/v1${path}`, { method,
      headers: { authorization: `Bearer ${token}`, 'content-type': 'application/json' }, body: body && JSON.stringify(body) });
    return { status: r.status, body: await r.json().catch(() => null) };
  };
  try {
    const users = [];
    for (let i = 0; i < 12; i++) users.push((await call('POST', '/auth/google', '', { credential: `u${i}` })).body.token);
    const [hostToken, ...others] = users;
    const { roomId, passcode } = (await call('POST', '/rooms', hostToken)).body;
    const path = `/rooms/${roomId}`;
    const mine = (await call('GET', '/dashboard', hostToken)).body.rooms;
    assert.deepEqual([mine.length, mine[0].isHost], [1, true]);
    assert.equal((await call('GET', '/dashboard', others[0])).body.rooms.length, 0);
    assert.equal((await call('GET', `${path}/participants`, '')).status, 401);
    assert.equal((await call('POST', `${path}/join`, others[0], { passcode: 'bad' })).status, 403);
    const joins = await Promise.all(others.map(t => call('POST', `${path}/join`, t, { passcode })));
    assert.equal(joins.filter(j => j.status === 200).length, 9);
    const guest = others[joins.findIndex(j => j.status === 200)];
    const media = await call('POST', `${path}/media-token`, guest);
    const claims = JSON.parse(Buffer.from(media.body.token.split('.')[1], 'base64url'));
    assert.deepEqual([claims.video.room, claims.video.roomJoin], [roomId, true]);
    const outsider = others[joins.findIndex(j => j.status !== 200)];
    assert.equal((await call('POST', `${path}/media-token`, outsider)).status, 403);
    assert.equal((await call('POST', `${path}/start`, guest)).status, 403);
    const secondDevice = (await call('POST', '/auth/google', '', { credential: 'u0' })).body.token;
    assert.equal((await call('GET', '/auth/me', secondDevice)).status, 200);
    assert.equal((await call('POST', `${path}/start`, hostToken)).status, 200);
    assert.equal((await call('GET', '/auth/me', secondDevice)).status, 401);
    assert.equal((await call('GET', '/auth/me', hostToken)).status, 200);
    const batch = { observations: [{ timestamp: new Date().toISOString(), analysisStatus: 'completed', faceDetected: true }] };
    const send = () => call('POST', `${path}/observations`, guest, batch);
    assert.equal((await send()).status, 403);
    await call('PUT', `${path}/consent`, guest, { granted: true });
    assert.equal((await send()).body.stored, 1);
    assert.equal((await send()).body.stored, 0);
    await call('PUT', `${path}/consent`, guest, { granted: false });
    assert.equal((await send()).status, 403);
    const indexes = await mongoose.model('AiObservation').collection.indexes();
    assert.equal(indexes.find(i => i.expireAfterSeconds)?.expireAfterSeconds, 90 * 86400);
  } finally { server.close(); await mongoose.disconnect(); }
});

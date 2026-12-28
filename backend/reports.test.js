import test from 'node:test';
import assert from 'node:assert';
import mongoose from 'mongoose';
import { createApp } from './app.js';
import { Report } from './models.js';
import { generateReports } from './reports.js';

test('alerts, private reports and no duplicates', async () => {
  await mongoose.connect('mongodb://127.0.0.1:27017/test_reports');
  await mongoose.connection.dropDatabase();
  await Promise.all(Object.values(mongoose.models).map(m => m.init()));
  const server = createApp({ secret: 's', verifyGoogle: async c => ({ sub: c, name: c }) }).listen(0);
  const call = async (method, path, token, body) => {
    const r = await fetch(`http://127.0.0.1:${server.address().port}/api/v1${path}`, { method,
      headers: { authorization: `Bearer ${token}`, 'content-type': 'application/json' }, body: body && JSON.stringify(body) });
    return { status: r.status, body: await r.json().catch(() => null) };
  };
  try {
    const t = [];
    for (let i = 0; i < 4; i++) t.push((await call('POST', '/auth/google', '', { credential: `u${i}` })).body.token);
    const { roomId, passcode } = (await call('POST', '/rooms', t[0])).body;
    for (const x of t.slice(1)) await call('POST', `/rooms/${roomId}/join`, x, { passcode });
    await call('POST', `/rooms/${roomId}/start`, t[0]);
    const start = Date.now();
    const observations = Array.from({ length: 40 }, (_, i) => ({ timestamp: new Date(start + i * 1000).toISOString(),
      analysisStatus: 'completed', faceDetected: false }));
    for (const x of t.slice(0, 3)) {
      await call('PUT', `/rooms/${roomId}/consent`, x, { granted: true });
      await call('POST', `/rooms/${roomId}/observations`, x, { observations });
    }
    assert.equal((await call('GET', `/rooms/${roomId}/alerts`, t[1])).body.length, 2);
    assert.equal((await call('GET', `/rooms/${roomId}/alerts`, t[0])).body.length, 6);
    assert.equal((await call('GET', `/reports/rooms/${roomId}/me`, t[1])).status, 409);
    assert.equal((await call('GET', `/rooms/${roomId}/monitor`, t[1])).status, 403);
    const rows = (await call('GET', `/rooms/${roomId}/monitor`, t[0])).body;
    const by = name => rows.find(r => r.name === name);
    assert.deepEqual([by('u1').status, by('u1').alertCount, by('u3').status], ['active', 2, 'no_consent']);
    await call('POST', `/rooms/${roomId}/end`, t[0]);
    assert.equal((await call('GET', `/reports/rooms/${roomId}/me`, t[1])).body.engagement.score, 0);
    assert.equal((await call('GET', `/reports/rooms/${roomId}/me`, t[3])).body.engagement.score, null);
    assert.equal((await call('GET', `/reports/rooms/${roomId}/overall`, t[1])).status, 403);
    assert.equal((await call('GET', `/reports/rooms/${roomId}/overall`, t[0])).body.analysed, 3);
    await generateReports(roomId);
    assert.equal(await Report.countDocuments(), 5);
    assert.equal((await call('PATCH', '/settings', t[1], { theme: 'pink' })).status, 400);
    assert.equal((await call('PATCH', '/settings', t[1], { theme: 'dark' })).body.theme, 'dark');
    assert.equal((await call('GET', '/users/me', t[1])).body.stats.attended, 1);
    assert.equal((await call('DELETE', '/users/me', t[1])).status, 204);
    assert.equal((await call('GET', '/users/me', t[1])).status, 401);
    assert.equal(await Report.countDocuments(), 4);
  } finally { server.close(); await mongoose.disconnect(); }
});

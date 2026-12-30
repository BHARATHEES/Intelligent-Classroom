import test from 'node:test';
import assert from 'node:assert';
import mongoose from 'mongoose';
import jwt from 'jsonwebtoken';
import { io as connect } from 'socket.io-client';
import { createApp } from './app.js';
import { attachSockets } from './sockets.js';
import { User, Room } from './models.js';

test('only members join and receive chat', async () => {
  await mongoose.connect('mongodb://127.0.0.1:27017/test_sockets');
  await mongoose.connection.dropDatabase();
  const options = { secret: 's', origin: '*' };
  const app = createApp(options);
  const server = app.listen(0);
  const io = attachSockets(server, app, options);
  const clients = [];
  try {
    const [a, b] = await User.create([{ googleId: 'a', name: 'A', sids: ['1', '2'] }, { googleId: 'b', name: 'B', sids: ['1'] }]);
    const room = await Room.create({ hostId: a._id, members: [a._id], passcodeHash: 'x' });
    const client = token => { const c = connect(`http://127.0.0.1:${server.address().port}`, { auth: { token } }); clients.push(c); return c; };
    assert.equal((await new Promise(r => client('bad').on('connect_error', r))).message, 'Sign in required');
    const member = client(jwt.sign({ sub: a.id, sid: '1' }, 's')), outsider = client(jwt.sign({ sub: b.id, sid: '1' }, 's'));
    assert.equal((await member.emitWithAck('room:join', room.id)).ok, true);
    assert.equal((await outsider.emitWithAck('room:join', room.id)).error, 'Not a member');
    let leaked = false;
    outsider.on('chat:message', () => { leaked = true; });
    const got = new Promise(r => member.on('chat:message', r));
    member.emit('chat:message', ' hello ');
    assert.equal((await got).text, 'hello');
    await new Promise(r => setTimeout(r, 200));
    assert.equal(leaked, false);
    // A second device entering a live session signs the first one out.
    await Room.updateOne({ _id: room._id }, { status: 'live' });
    const kicked = new Promise(r => member.on('logged-out', r));
    await client(jwt.sign({ sub: a.id, sid: '2' }, 's')).emitWithAck('room:join', room.id);
    await kicked;
    assert.deepEqual([...(await User.findById(a._id)).sids], ['2']);
  } finally { clients.forEach(c => c.close()); io.close(); await mongoose.disconnect(); }
});

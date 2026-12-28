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
    const [a, b] = await User.create([{ googleId: 'a', name: 'A' }, { googleId: 'b', name: 'B' }]);
    const room = await Room.create({ hostId: a._id, members: [a._id], passcodeHash: 'x' });
    const client = token => { const c = connect(`http://127.0.0.1:${server.address().port}`, { auth: { token } }); clients.push(c); return c; };
    assert.equal((await new Promise(r => client('bad').on('connect_error', r))).message, 'Sign in required');
    const member = client(jwt.sign({ sub: a.id }, 's')), outsider = client(jwt.sign({ sub: b.id }, 's'));
    assert.equal((await member.emitWithAck('room:join', room.id)).ok, true);
    assert.equal((await outsider.emitWithAck('room:join', room.id)).error, 'Not a member');
    let leaked = false;
    outsider.on('chat:message', () => { leaked = true; });
    const got = new Promise(r => member.on('chat:message', r));
    member.emit('chat:message', ' hello ');
    assert.equal((await got).text, 'hello');
    await new Promise(r => setTimeout(r, 200));
    assert.equal(leaked, false);
  } finally { clients.forEach(c => c.close()); io.close(); await mongoose.disconnect(); }
});

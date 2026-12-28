import mongoose from 'mongoose';
import { OAuth2Client } from 'google-auth-library';
import { createApp } from './app.js';
import { attachSockets } from './sockets.js';
const { MONGODB_URI, JWT_SECRET, GOOGLE_CLIENT_ID, CLIENT_ORIGIN, PORT = 4000 } = process.env;
if (!MONGODB_URI || !JWT_SECRET || !GOOGLE_CLIENT_ID || !CLIENT_ORIGIN) throw new Error('Missing values in .env');
const google = new OAuth2Client(GOOGLE_CLIENT_ID);
const verifyGoogle = async idToken => (await google.verifyIdToken({ idToken, audience: GOOGLE_CLIENT_ID })).getPayload();
await mongoose.connect(MONGODB_URI);
const app = createApp({ verifyGoogle, secret: JWT_SECRET, origin: CLIENT_ORIGIN,
  livekit: { url: process.env.LIVEKIT_URL, key: process.env.LIVEKIT_API_KEY, secret: process.env.LIVEKIT_API_SECRET } });
const server = app.listen(PORT, () => console.log(`API on ${PORT}`));
attachSockets(server, app, { secret: JWT_SECRET, origin: CLIENT_ORIGIN });

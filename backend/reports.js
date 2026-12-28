import { Room, Consent, Observation, Alert, Report } from './models.js';
import { createAlertTracker, engagement, gestureEvents } from '../frontend/src/ai/analysis.js';

const trackers = new Map(); // in memory: alert timers restart if the server restarts

export async function raiseAlerts(roomId, userId, observations) {
  const key = `${roomId}:${userId}`;
  if (!trackers.has(key)) trackers.set(key, createAlertTracker());
  const found = observations.sort((a, b) => Date.parse(a.timestamp) - Date.parse(b.timestamp)).flatMap(trackers.get(key));
  if (found.length) await Alert.insertMany(found.map(a => ({ ...a, roomId, userId })));
  return found;
}

const count = (list, pick) => list.reduce((t, x) => (pick(x) ? { ...t, [pick(x)]: (t[pick(x)] ?? 0) + 1 } : t), {});
const shape = o => ({ analysisStatus: o.analysisStatus, faceDetected: o.faceDetected, headPose: { direction: o.direction } });

export async function generateReports(roomId) {
  const room = await Room.findById(roomId);
  const [observations, alerts, consents] = await Promise.all(
    [Observation, Alert, Consent].map(M => M.find({ roomId }).sort({ timestamp: 1 }).lean()));
  const ids = [...new Set([...room.members, ...consents.map(c => c.userId)].map(String))];
  const durationSeconds = Math.round((room.endedAt - room.startedAt) / 1000);
  const analysed = [];
  const individual = ids.map(userId => {
    const granted = consents.some(c => String(c.userId) === userId && c.granted);
    const own = granted ? observations.filter(o => String(o.userId) === userId) : [];
    const mine = granted ? alerts.filter(a => String(a.userId) === userId) : [];
    const minutes = Object.groupBy(own, o => Math.max(0, Math.floor((o.timestamp - room.startedAt) / 60000)));
    const data = { durationSeconds, consent: granted ? 'granted' : 'not_granted_or_withdrawn',
      engagement: engagement(own.map(shape)), samples: own.length,
      headDirections: count(own, o => o.direction), expressions: count(own, o => o.expression), gestures: gestureEvents(own), alerts: mine.map(a => ({ type: a.type, timestamp: a.timestamp })),
      timeline: Object.entries(minutes).map(([minute, list]) => ({ minute: Number(minute),
        ...engagement(list.map(shape), { minSamples: 10, weights: { face: 0.5, forward: 0.5 } }) })),
      limitations: 'Estimates only. Expression predictions do not show how a person actually feels.' };
    if (data.engagement.status === 'ok') analysed.push({ data, own, mine });
    return { userId, data };
  });
  // With fewer than 3 people, an average would reveal someone's individual result to the host.
  const enough = analysed.length >= 3;
  const perMinute = Object.groupBy(analysed.flatMap(a => a.data.timeline.filter(x => x.status === 'ok')), x => x.minute);
  const overall = { durationSeconds,
    coverage: enough ? analysed.reduce((s, a) => s + a.data.engagement.coverage, 0) / analysed.length : null,
    // A minute is shown only when at least 3 people have enough samples in it.
    timeline: enough ? Object.entries(perMinute).filter(([, l]) => l.length >= 3).map(([minute, l]) =>
      ({ minute: Number(minute), score: Math.round(l.reduce((s, x) => s + x.score, 0) / l.length) })) : [], totalParticipants: ids.length, analysed: analysed.length,
    status: enough ? 'ok' : 'insufficient_data',
    indicator: enough ? Math.round(analysed.reduce((s, a) => s + a.data.engagement.score, 0) / analysed.length) : null,
    headDirections: enough ? count(analysed.flatMap(a => a.own), o => o.direction) : null,
    expressions: enough ? count(analysed.flatMap(a => a.own), o => o.expression) : null,
    gestures: enough ? analysed.reduce((t, a) => { for (const [g, n] of Object.entries(a.data.gestures)) t[g] = (t[g] ?? 0) + n; return t; }, {}) : null,
    alertSummary: enough ? count(analysed.flatMap(a => a.mine), a => a.type) : null };
  // $setOnInsert plus the unique index makes retries safe.
  await Report.bulkWrite([...individual, { userId: null, data: overall }].map(r => ({ updateOne: {
    filter: { roomId: room._id, userId: r.userId }, update: { $setOnInsert: { data: r.data } }, upsert: true } })));
}

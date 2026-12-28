import test from 'node:test';
import assert from 'node:assert';
import { createAlertTracker, engagement, headDirection, pickExpression, gestureEvents, handGestures, createOscillation } from './frontend/src/ai/analysis.js';
const obs = (s, extra) => ({ timestamp: new Date(s * 1000).toISOString(), analysisStatus: 'completed', faceDetected: false, ...extra });
test('alert needs sustained absence and respects cooldown', () => {
  const track = createAlertTracker();
  const alerts = Array.from({ length: 20 }, (_, s) => track(obs(s))).flat();
  assert.equal(alerts.length, 1);
});
test('a gap resets the timer', () => {
  const track = createAlertTracker();
  assert.equal([0, 1, 60].flatMap(s => track(obs(s))).length, 0);
});
test('failed samples are not scored as zero', () => {
  assert.equal(engagement([obs(0, { analysisStatus: 'failed' })]).score, null);
});
test('identity matrix is forward', () => {
  assert.equal(headDirection([1,0,0,0, 0,1,0,0, 0,0,1,0, 0,0,0,1]), 'forward');
});
test('weak expression scores are not reported', () => {
  assert.equal(pickExpression({ happy: 0.3, sad: 0.2 }).expression, null);
  assert.equal(pickExpression({ happy: 0.9, sad: 0.1 }).expression, 'happy');
});
test('gestures need two samples; a raised palm alerts after holding', () => {
  const up = { gestures: ['hand_raised'], faceDetected: true };
  assert.deepEqual(gestureEvents([up, { gestures: [] }, up, up, up]), { hand_raised: 1 });
  const track = createAlertTracker();
  assert.equal([0, 1, 2, 3].flatMap(s => track(obs(s, up)))[0].type, 'hand_raised');
  const points = Array(21).fill({ y: 0.5 }); points[12] = { y: 0.3 };
  assert.deepEqual(handGestures({ landmarks: [points], gestures: [[{ categoryName: 'Open_Palm' }]] }), ['hand_raised']);
});
test('back-and-forth movement is detected, a single turn is not', () => {
  const run = values => { const detect = createOscillation({ amplitude: 8, reversals: 2 });
    return values.filter((v, i) => detect(v, 1000 + i * 200)).length; };
  assert.equal(run([0, 12, -12, 12, 0]), 1);
  assert.equal(run([0, 10, 20, 30, 30, 0]), 0);
  assert.equal(run([0, 2, -2, 2, -2]), 0);
  assert.deepEqual(gestureEvents([{ gestures: ['nod'] }, { gestures: [] }]), { nod: 1 });
});
test('camera off and AI failure raise separate alerts', () => {
  const alerts = extra => { const track = createAlertTracker();
    return Array.from({ length: 8 }, (_, s) => track(obs(s, { analysisStatus: 'failed', ...extra }))).flat().map(a => a.type); };
  assert.deepEqual(alerts({ cameraOff: true }), ['camera_off']);
  assert.deepEqual(alerts({}), ['ai_unavailable']);
});

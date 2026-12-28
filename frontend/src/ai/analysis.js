export const CONFIG = { yaw: 25, pitch: 18, sustainMs: 5000, cooldownMs: 30000, maxGapMs: 3000, minSamples: 30,
  sustainFor: { hand_raised: 1500 }, minExpression: 0.5,
  weights: { face: 0.5, forward: 0.5 } };

// MediaPipe facial transformation matrix (column-major 4x4). Signs need webcam calibration.
export function headAngles(m) {
  const deg = 180 / Math.PI;
  return { yaw: Math.asin(Math.max(-1, Math.min(1, -m[2]))) * deg, pitch: Math.atan2(m[6], m[10]) * deg };
}

export function headDirection(m, c = CONFIG) {
  const { yaw, pitch } = headAngles(m);
  if (Math.abs(yaw) > c.yaw) return yaw > 0 ? 'right' : 'left';
  if (Math.abs(pitch) > c.pitch) return pitch > 0 ? 'down' : 'up';
  return 'forward';
}

const RULES = {
  hand_raised: o => Boolean(o.gestures?.includes('hand_raised')),
  camera_off: o => o.cameraOff === true,
  ai_unavailable: o => o.analysisStatus === 'failed' && !o.cameraOff,
  face_missing: o => o.analysisStatus === 'completed' && !o.faceDetected,
  looking_down: o => o.headPose?.direction === 'down',
  looking_away: o => ['left', 'right'].includes(o.headPose?.direction),
};

// One tracker per participant. Failed samples and long gaps reset the timers.
export function createAlertTracker(c = CONFIG) {
  const since = {}, last = {};
  let previous = null;
  return (o) => {
    const t = Date.parse(o.timestamp);
    const gap = previous !== null && t - previous > c.maxGapMs;
    previous = t;
    return Object.entries(RULES).flatMap(([type, matches]) => {
      if (gap || !matches(o)) delete since[type];
      if (!matches(o)) return [];
      since[type] ??= t;
      if (t - since[type] < (c.sustainFor?.[type] ?? c.sustainMs) || t - (last[type] ?? -Infinity) < c.cooldownMs) return [];
      last[type] = t;
      return [{ type, timestamp: o.timestamp }];
    });
  };
}

// score = 100 * (0.5 * face visible ratio + 0.5 * forward ratio). Not a psychological measure.
export function engagement(observations, c = CONFIG) {
  const done = observations.filter(o => o.analysisStatus === 'completed');
  const coverage = observations.length ? done.length / observations.length : 0;
  if (done.length < c.minSamples) return { status: 'insufficient_data', score: null, coverage };
  const face = done.filter(o => o.faceDetected).length / done.length;
  const forward = done.filter(o => o.headPose?.direction === 'forward').length / done.length;
  return { status: 'ok', score: Math.round(100 * (c.weights.face * face + c.weights.forward * forward)), coverage };
}

export function pickExpression(scores, c = CONFIG) {
  const [expression, confidence] = Object.entries(scores ?? {}).sort((a, b) => b[1] - a[1])[0] ?? [];
  return confidence >= c.minExpression ? { expression, expressionConfidence: confidence } : { expression: null };
}

// An open palm held high, fingers upward, counts as a raised hand. Coordinates run 0 (top) to 1.
export function handGestures(result) {
  const found = (result.landmarks ?? []).map((points, i) => {
    const name = result.gestures?.[i]?.[0]?.categoryName;
    if (name === 'Open_Palm' && points[0].y < 0.7 && points[12].y < points[0].y) return 'hand_raised';
    return name && name !== 'None' ? name : null;
  }).filter(Boolean);
  return [...new Set(found)];
}

// One event per gesture that appears in two samples in a row, until it is released.
export function gestureEvents(observations) {
  const events = {}, run = {};
  for (const o of observations) {
    const now = o.gestures ?? [];
    for (const g of Object.keys(run)) if (!now.includes(g)) delete run[g];
    for (const g of now) {
      run[g] = (run[g] ?? 0) + 1;
      // A movement is reported once when complete; a pose must hold for two samples.
      if (run[g] === (MOVEMENTS.includes(g) ? 1 : 2)) events[g] = (events[g] ?? 0) + 1;
    }
  }
  return events;
}

export const MOVEMENTS = ['wave', 'nod', 'head_shake'];

// Detects back-and-forth movement: enough direction reversals of a minimum size within a time window.
export function createOscillation({ amplitude, reversals, windowMs = 2000, maxGapMs = 600 }) {
  let extreme = null, direction = 0, turns = [], last = 0;
  const reset = () => { extreme = null; direction = 0; turns = []; };
  return (value, t) => {
    if (value === null || t - last > maxGapMs) reset();
    last = t;
    if (value === null) return false;
    if (extreme === null) { extreme = value; return false; }
    const change = value - extreme;
    if (direction !== 0 && Math.sign(change) === direction) extreme = value; // still moving the same way
    else if (Math.abs(change) >= amplitude) {
      if (direction !== 0) turns.push(t);
      direction = Math.sign(change);
      extreme = value;
    }
    turns = turns.filter(x => t - x <= windowMs);
    if (turns.length < reversals) return false;
    reset();
    return true;
  };
}

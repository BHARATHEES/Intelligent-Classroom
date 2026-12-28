import { FaceLandmarker, GestureRecognizer, FilesetResolver } from '@mediapipe/tasks-vision';
import { headAngles, headDirection, pickExpression, handGestures, createOscillation } from './analysis.js';

const GESTURE_MODEL = 'https://storage.googleapis.com/mediapipe-models/gesture_recognizer/gesture_recognizer/float16/1/gesture_recognizer.task';

async function loadExpressions() {
  const faceapi = await import('@vladmandic/face-api');
  await faceapi.nets.tinyFaceDetector.loadFromUri('/models');
  await faceapi.nets.faceExpressionNet.loadFromUri('/models');
  return async video => pickExpression(
    (await faceapi.detectSingleFace(video, new faceapi.TinyFaceDetectorOptions()).withFaceExpressions())?.expressions);
}

let loading; // loaded once per browser tab and reused

// Loading only downloads and prepares the models. No camera frame is analysed here.
export function loadModels(wasmPath, modelPath) {
  loading ??= (async () => {
    const files = await FilesetResolver.forVisionTasks(wasmPath);
    // Optional models: if one fails to load, the rest of the analysis still runs.
    const optional = p => p.catch(e => { console.warn('AI module unavailable:', e); return null; });
    const [model, hands, expressions] = await Promise.all([
      FaceLandmarker.createFromOptions(files, { baseOptions: { modelAssetPath: modelPath },
        runningMode: 'VIDEO', outputFacialTransformationMatrixes: true }),
      optional(GestureRecognizer.createFromOptions(files, {
        baseOptions: { modelAssetPath: GESTURE_MODEL }, runningMode: 'VIDEO', numHands: 2 })),
      optional(loadExpressions()),
    ]);
    await expressions?.(Object.assign(document.createElement('canvas'), { width: 224, height: 224 })).catch(() => {}); // warm up
    return { model, hands, expressions };
  })().catch(e => { loading = undefined; throw e; }); // allow a retry
  return loading;
}

// Call the returned function on session end or consent withdrawal.
export async function startSampling({ video, consent, wasmPath, modelPath, onObservation, intervalMs = 750, motionMs = 200 }) {
  if (!consent) throw new Error('AI consent required');
  const { model, hands, expressions } = await loadModels(wasmPath, modelPath);
  // Movement needs more frames than a stored observation, so track at motionMs and report at intervalMs.
  // Wide time windows so that slower computers can still follow a slow movement.
  const slow = { windowMs: 3500, maxGapMs: 1200 };
  const wave = createOscillation({ amplitude: 0.04, reversals: 2, ...slow }); // fraction of frame width
  const nod = createOscillation({ amplitude: 6, reversals: 2, ...slow });     // degrees
  const shake = createOscillation({ amplitude: 8, reversals: 2, ...slow });
  let frames = 0;
  const moved = new Set();
  let stopped = false, timer, lastReport = 0;
  const tick = async () => {
    const o = { timestamp: new Date().toISOString(), analysisStatus: 'completed', expression: null, gestures: [] };
    const now = performance.now(), report = now - lastReport >= intervalMs;
    frames += 1;
    try {
      if (!video.srcObject) o.cameraOff = true;
      if (video.readyState < 2) throw new Error('no frame');
      const matrix = model.detectForVideo(video, now).facialTransformationMatrixes?.[0];
      o.faceDetected = Boolean(matrix);
      if (matrix) o.headPose = { direction: headDirection(matrix.data) };
      const angles = matrix ? headAngles(matrix.data) : null;
      if (nod(angles?.pitch ?? null, now)) moved.add('nod');
      if (shake(angles?.yaw ?? null, now)) moved.add('head_shake');
      const found = hands?.recognizeForVideo(video, now);
      if (wave(found?.landmarks?.[0]?.[12].x ?? null, now)) moved.add('wave');
      if (report) {
        o.gestures = [...(found ? handGestures(found) : []), ...moved];
        if (matrix && expressions) Object.assign(o, await expressions(video).catch(() => null));
      }
    } catch { o.analysisStatus = 'failed'; }
    if (stopped) return;
    if (report) {
      if (lastReport) o.motionFps = Math.round((10000 * frames) / (now - lastReport)) / 10; // shown on screen only
      frames = 0; lastReport = now; moved.clear(); onObservation(o);
    }
    timer = setTimeout(tick, Math.max(30, motionMs - (performance.now() - now))); // scheduled after inference, so jobs never overlap
  };
  tick();
  return () => { stopped = true; clearTimeout(timer); };
}

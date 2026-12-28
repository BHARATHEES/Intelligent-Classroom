import { useEffect, useRef, useState } from 'react';
import { useParams, useNavigate, Link } from 'react-router-dom';
import { Alert, Button, Form, ListGroup, Toast, ToastContainer } from 'react-bootstrap';
import { api } from './api.js';
import { io } from 'socket.io-client';
import Chat from './Chat.jsx';
import Monitor from './Monitor.jsx';
import { prefs, capture } from './prefs.js';
import { LiveKitRoom, VideoConference, useLocalParticipant } from '@livekit/components-react';
import '@livekit/components-styles';
import { startSampling, loadModels } from './ai/frameSampler.js';

const WASM = 'https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@0.10.14/wasm';
const MODEL = 'https://storage.googleapis.com/mediapipe-models/face_landmarker/face_landmarker/float16/1/face_landmarker.task';

// Feeds the call's own camera to the AI, so turning the camera off also stops analysis.
function AiFeed({ video }) {
  const { cameraTrack, isCameraEnabled } = useLocalParticipant();
  const track = isCameraEnabled ? cameraTrack?.track?.mediaStreamTrack : null;
  useEffect(() => {
    if (video.current) video.current.srcObject = track ? new MediaStream([track]) : null;
  }, [track]);
  return null;
}

export default function Room() {
  const { roomId } = useParams();
  const go = useNavigate();
  const path = `/rooms/${roomId}`;
  const video = useRef(null), buffer = useRef([]);
  const [room, setRoom] = useState(), [alerts, setAlerts] = useState([]), [latest, setLatest] = useState();
  const [movement, setMovement] = useState('none');
  const [consent, setConsent] = useState(false), [error, setError] = useState('');
  const [call, setCall] = useState(null);
  const [ready, setReady] = useState(false);
  useEffect(() => {
    loadModels(WASM, MODEL).then(() => setReady(true))
      .catch(() => setError('AI models could not load. Check your internet and reload.'));
  }, []);
  const socket = useRef(null), [messages, setMessages] = useState([]);
  // Pop up only alerts that arrive after the page has loaded its first list.
  const newest = useRef(null), [toast, setToast] = useState(null);
  const show = e => setError(e.message);

  const flush = async () => {
    const batch = buffer.current.splice(0, 100);
    if (batch.length) await api(`${path}/observations`, 'POST', { observations: batch })
      .catch(e => { buffer.current.unshift(...batch); show(e); });
  };

  useEffect(() => {
    if (call) return; // during a call, AiFeed supplies the camera
    let stream, gone = false;
    navigator.mediaDevices.getUserMedia({ video: { deviceId: capture('videoinput').deviceId, ...capture('videoinput').resolution } }).then(s => {
      if (gone) return s.getTracks().forEach(t => t.stop());
      stream = s; video.current.srcObject = s;
    }).catch(() => setError('Camera unavailable or permission denied'));
    return () => { gone = true; stream?.getTracks().forEach(t => t.stop()); if (video.current) video.current.srcObject = null; };
  }, [roomId, call]);

  useEffect(() => {
    const poll = () => Promise.all([api(path), api(`${path}/alerts`)]).then(([r, a]) => { setRoom(r); setAlerts(a);
      const top = a[0]?._id ?? '';
      if (newest.current !== null && top && top !== newest.current && (localStorage.getItem('notifications') ?? 'on') === 'on') setToast(a[0]);
      newest.current = top; }).catch(show);
    poll();
    const timer = setInterval(poll, 5000); // fallback if the live connection drops
    const s = io(import.meta.env.VITE_SOCKET_URL || undefined, { auth: { token: sessionStorage.token } });
    socket.current = s;
    s.on('connect', () => s.emit('room:join', roomId)); // also runs after reconnecting
    s.on('alert:created', poll);
    s.on('session:changed', poll);
    s.on('chat:message', m => setMessages(list => [...list.slice(-99), m]));
    return () => { clearInterval(timer); s.close(); setMessages([]); };
  }, [roomId]);

  const live = room?.status === 'live';
  useEffect(() => {
    if (!consent || !live) return;
    let stop, cancelled = false;
    const timer = setInterval(flush, 5000);
    startSampling({ video: video.current, consent, wasmPath: WASM, modelPath: MODEL,
      onObservation: o => { if (!cancelled) { buffer.current.push(o); setLatest(o);
        const seen = o.gestures.filter(g => ['wave', 'nod', 'head_shake'].includes(g));
        if (seen.length) setMovement(`${seen.join(', ')} at ${new Date().toLocaleTimeString()}`); } } })
      .then(s => (cancelled ? s() : (stop = s)))
      .catch(() => {
        setError('AI analysis unavailable. You can stay in the room.');
        if (cancelled) return;
        // Report the failure so the host can see it.
        const report = setInterval(() => buffer.current.push({ timestamp: new Date().toISOString(), analysisStatus: 'failed', faceDetected: false }), 1000);
        stop = () => clearInterval(report);
      });
    return () => { cancelled = true; stop?.(); clearInterval(timer); };
  }, [consent, live]);

  useEffect(() => { if (room?.status === 'ended') setCall(null); }, [room?.status]);
  const joinVideo = () => api(`${path}/media-token`, 'POST').then(setCall).catch(show);

  const changeConsent = async granted => {
    if (!granted) { setConsent(false); buffer.current = []; }
    try { await api(`${path}/consent`, 'PUT', { granted }); setConsent(granted); } catch (e) { show(e); }
  };
  const leave = async () => {
    try { if (live && consent) await flush(); await api(`${path}/leave`, 'POST'); go('/'); } catch (e) { show(e); }
  };
  const change = async action => {
    try { if (action === 'end') await flush(); await api(`${path}/${action}`, 'POST'); setRoom(await api(path)); }
    catch (e) { show(e); }
  };

  return (<>
    <ToastContainer position="top-end" containerPosition="fixed" className="p-3">
      <Toast show={Boolean(toast)} onClose={() => setToast(null)} delay={5000} autohide>
        <Toast.Header><strong className="me-auto">New alert</strong></Toast.Header>
        <Toast.Body>{toast?.type.replaceAll('_', ' ')}{room?.isHost && ` · ${toast?.name ?? ''}`}</Toast.Body>
      </Toast>
    </ToastContainer>
    <h4>Room {roomId}</h4>
    <p>Status: {room?.status ?? 'loading'} · {room?.count ?? 0}/10 joined</p>
    {error && <Alert variant="warning" dismissible onClose={() => setError('')}>{error}</Alert>}
    <video ref={video} autoPlay muted playsInline className="w-100 rounded bg-dark" style={{ maxWidth: call ? 180 : 480 }} />
    <p className="text-muted">{call ? 'Your AI analysis input' : 'Camera preview'}</p>
    {!call && room && room.status !== 'ended' && <Button className="mb-2" onClick={joinVideo}>Join video call</Button>}
    {call && <LiveKitRoom serverUrl={call.url} token={call.token} connect video audio options={{ videoCaptureDefaults: capture('videoinput'), audioCaptureDefaults: capture('audioinput') }} data-lk-theme="default"
      onDisconnected={() => setCall(null)} onError={show} onMediaDeviceFailure={() => setError('Camera or microphone unavailable')}>
      <AiFeed video={video} />
      <VideoConference />
    </LiveKitRoom>}
    {(prefs().aiEnabled ?? true) && <Form.Check type="switch" id="consent" checked={consent} onChange={e => changeConsent(e.target.checked)}
      label="I consent to AI analysis in my browser. Only derived results are sent, never video." />}
    <p className="text-muted">{ready ? 'AI models ready' : 'Loading AI models…'}</p>
    {latest && consent && live && <p>Face: {latest.faceDetected ? 'detected' : 'not detected'} · Head: {latest.headPose?.direction ?? 'unknown'} · Expression: {latest.expression ?? 'uncertain'} · Gestures: {latest.gestures?.join(', ') || 'none'}
      <br />Last movement: {movement} · Motion checks per second: {latest.motionFps ?? '…'}</p>}
    {room?.isHost && room.status === 'waiting' && <Button onClick={() => change('start')}>Start session</Button>}
    {room?.isHost && live && <Button variant="danger" onClick={() => change('end')}>End session</Button>}
    {room && !room.isHost && room.status !== 'ended' && <Button variant="outline-danger" onClick={leave}>Leave room</Button>}
    {room?.status === 'ended' && <Link to={`/report/${roomId}/me`}>My report</Link>}
    {room?.status === 'ended' && room.isHost && <Link className="ms-3" to={`/report/${roomId}/overall`}>Overall report</Link>}
    {room?.isHost && live && <Monitor roomId={roomId} />}
    {room && room.status !== 'ended' && <Chat messages={messages} onSend={t => socket.current?.emit('chat:message', t)} />}
    <h5 className="mt-3">Alerts</h5>
    <ListGroup>{alerts.map(a => <ListGroup.Item key={a._id}>
      {a.type.replaceAll('_', ' ')} · {new Date(a.timestamp).toLocaleTimeString()} {room?.isHost && `· ${a.name ?? 'Unknown'}`}
    </ListGroup.Item>)}</ListGroup>
  </>);
}

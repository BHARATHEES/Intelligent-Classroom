import { useEffect, useRef, useState } from 'react';
import { useParams, useNavigate, Link } from 'react-router-dom';
import { Alert, Button, Form, ListGroup, Toast, ToastContainer, Badge, Row, Col } from 'react-bootstrap';
import { api, signOut } from './api.js';
import { io } from 'socket.io-client';
import Chat from './Chat.jsx';
import VideoGrid from './VideoGrid.jsx';
import Monitor from './Monitor.jsx';
import { prefs, capture } from './prefs.js';
import { LiveKitRoom, useLocalParticipant } from '@livekit/components-react';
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
  const [view, setView] = useState('video'), [copied, setCopied] = useState(false);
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
    s.on('logged-out', signOut);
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

  const invite = sessionStorage[`invite:${roomId}`];
  const copyInvite = () => navigator.clipboard.writeText(`${location.origin}/join/${roomId}#${invite}`)
    .then(() => setCopied(true)).catch(() => setError('Could not copy the link'));
  const monitoring = room?.isHost && live;

  return (<div className="room-page">
    <ToastContainer position="top-end" containerPosition="fixed" className="p-3">
      <Toast show={Boolean(toast)} onClose={() => setToast(null)} delay={5000} autohide>
        <Toast.Header><strong className="me-auto">New alert</strong></Toast.Header>
        <Toast.Body>{toast?.type.replaceAll('_', ' ')}{room?.isHost && ` · ${toast?.name ?? ''}`}</Toast.Body>
      </Toast>
    </ToastContainer>
    <div className="panel d-flex flex-wrap gap-2 align-items-center mb-3">
      <div className="me-auto"><h4 className="mb-1">Classroom <small className="text-muted fs-6">#{roomId.slice(-6)}</small></h4>
        <Badge bg={live ? 'danger' : room?.status === 'waiting' ? 'warning' : 'secondary'}>{room?.status ?? 'loading'}</Badge>
        <span className="ms-2 small text-muted">{room?.count ?? 0}/10 joined</span></div>
      {invite && room?.status !== 'ended' && <Button variant="outline-primary" onClick={copyInvite}>{copied ? 'Link copied' : 'Copy invite'}</Button>}
      {!call && room && room.status !== 'ended' && <Button variant="outline-primary" onClick={joinVideo}>Join video call</Button>}
      {room?.isHost && room.status === 'waiting' && <Button onClick={() => change('start')}>Start session</Button>}
      {room?.isHost && live && <Button variant="danger" onClick={() => change('end')}>End session</Button>}
      {room && !room.isHost && room.status !== 'ended' && <Button variant="outline-danger" onClick={leave}>Leave room</Button>}
      {room?.status === 'ended' && <Link className="btn btn-primary" to={`/report/${roomId}/me`}>My report</Link>}
      {room?.status === 'ended' && room.isHost && <Link className="btn btn-outline-primary" to={`/report/${roomId}/overall`}>Overall report</Link>}
    </div>
    {error && <Alert variant="warning" dismissible onClose={() => setError('')}>{error}</Alert>}
    {room?.status !== 'ended' && <div className="panel mb-3">
      {(prefs().aiEnabled ?? true) && <Form.Check type="switch" id="consent" checked={consent} onChange={e => changeConsent(e.target.checked)}
        label="I consent to AI analysis in my browser. Only derived results are sent, never video." />}
      <div className="small text-muted">{ready ? 'AI models ready' : 'Loading AI models…'}
        {latest && consent && live && <> · Face: {latest.faceDetected ? 'detected' : 'not detected'} · Head: {latest.headPose?.direction ?? 'unknown'}
          {' '}· Expression: {latest.expression ?? 'uncertain'} · Gestures: {latest.gestures?.join(', ') || 'none'}
          {' '}· Last movement: {movement} · Checks/s: {latest.motionFps ?? '…'}</>}</div>
    </div>}
    <Row className="g-3">
      <Col lg={8} xl={9}>
        {monitoring && <div className="d-flex gap-2 mb-2">{[['video', 'Video'], ['monitor', 'Monitoring']].map(([key, text]) =>
          <Button key={key} size="sm" variant={view === key ? 'primary' : 'outline-primary'} onClick={() => setView(key)}>{text}</Button>)}</div>}
        {/* Both views stay mounted, so switching never interrupts the call. */}
        <div className={monitoring && view === 'monitor' ? 'd-none' : ''}>
          {/* During a call this element only feeds the AI, so it is hidden. */}
          <video ref={video} autoPlay muted playsInline aria-hidden={Boolean(call)} className={call ? 'ai-input' : 'preview'} />
          {call && <LiveKitRoom serverUrl={call.url} token={call.token} connect video audio options={{ adaptiveStream: true, dynacast: true, videoCaptureDefaults: capture('videoinput'), audioCaptureDefaults: capture('audioinput') }} data-lk-theme="default" className="call-area"
      onDisconnected={() => setCall(null)} onError={show} onMediaDeviceFailure={() => setError('Camera or microphone unavailable')}>
      <AiFeed video={video} />
      <VideoGrid />
    </LiveKitRoom>}
        </div>
        {monitoring && view === 'monitor' && <div className="panel"><Monitor roomId={roomId} /></div>}
      </Col>
      <Col lg={4} xl={3}>
        {room && room.status !== 'ended' && <div className="panel mb-3"><Chat messages={messages} onSend={t => socket.current?.emit('chat:message', t)} /></div>}
        <div className="panel"><h5>Alerts</h5>
          {!alerts.length && <p className="text-muted mb-0">No alerts.</p>}
          <ListGroup variant="flush" className="side-list">{alerts.map(a => <ListGroup.Item key={a._id} className="bg-transparent px-0">
            <span className="text-capitalize">{a.type.replaceAll('_', ' ')}</span>
            <div className="small text-muted">{new Date(a.timestamp).toLocaleTimeString()}{room?.isHost && ` · ${a.name ?? 'Unknown'}`}</div>
          </ListGroup.Item>)}</ListGroup></div>
      </Col>
    </Row>
  </div>);
}

import { useState } from 'react';
import { useParams, useLocation, useNavigate } from 'react-router-dom';
import { Alert, Button } from 'react-bootstrap';
import { api } from './api.js';

export default function Join() {
  const { roomId } = useParams();
  const passcode = useLocation().hash.slice(1); // the part after # is never sent to the web server
  const go = useNavigate();
  const [error, setError] = useState('');
  const join = async () => {
    const enter = () => go(`/room/${roomId}`, { replace: true });
    try { await api(`/rooms/${roomId}`); return enter(); } catch { /* not a member yet */ }
    try { await api(`/rooms/${roomId}/join`, 'POST', { passcode }); enter(); } catch (e) { setError(e.message); }
  };
  return (<>
    <h4>You’re invited to a classroom</h4>
    <p>Room {roomId}</p>
    {error && <Alert variant="danger">{error}</Alert>}
    <Button onClick={join}>Join room</Button>
  </>);
}

import { useEffect, useRef, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { BrowserRouter, Routes, Route, Link, useNavigate } from 'react-router-dom';
import { Alert, Button, Container, Form } from 'react-bootstrap';
import 'bootstrap/dist/css/bootstrap.min.css';
import { api } from './api.js';
import './responsive.css';
import './theme.css';
import Loading from './Loading.jsx';
import Landing from './Landing.jsx';
import Join from './Join.jsx';
import Room from './Room.jsx';
import Report from './Report.jsx';
import { Profile, Settings } from './Account.jsx';
import { prefs, savePrefs } from './prefs.js';
savePrefs(prefs());

function Login({ onDone }) {
  const button = useRef(null);
  const [error, setError] = useState('');
  useEffect(() => {
    const timer = setInterval(() => {
      if (!window.google) return;
      clearInterval(timer);
      window.google.accounts.id.initialize({ client_id: import.meta.env.VITE_GOOGLE_CLIENT_ID,
        callback: ({ credential }) => api('/auth/google', 'POST', { credential })
          .then(d => { sessionStorage.token = d.token; onDone(); }).catch(e => setError(e.message)) });
      window.google.accounts.id.renderButton(button.current, { theme: 'outline' });
    }, 200);
    return () => clearInterval(timer);
  }, []);
  return (<div><div ref={button} />{error && <Alert variant="danger">{error}</Alert>}</div>);
}

function Dashboard() {
  const go = useNavigate();
  const [created, setCreated] = useState(), [error, setError] = useState('');
  const [data, setData] = useState();
  useEffect(() => { api('/dashboard').then(setData).catch(e => setError(e.message)); }, [created]);
  const [copied, setCopied] = useState();
  const create = () => api('/rooms', 'POST').then(setCreated).catch(e => setError(e.message));
  const join = e => {
    e.preventDefault();
    const { roomId, passcode } = Object.fromEntries(new FormData(e.target));
    api(`/rooms/${roomId.trim()}/join`, 'POST', { passcode: passcode.trim() })
      .then(() => go(`/room/${roomId.trim()}`)).catch(x => setError(x.message));
  };
  return (<>
    {error && <Alert variant="danger">{error}</Alert>}
    {!data && !error && <Loading text="Loading your rooms… the server may take a minute to wake." />}
    {data && <><h4>Welcome, {data.user?.name}</h4>
      <p>{data.rooms.filter(r => r.isHost).length} created · {data.rooms.filter(r => !r.isHost).length} joined</p></>}
    <Button onClick={create}>Create room</Button>
    {created && <Alert className="mt-3">Room ID: <b>{created.roomId}</b><br />Passcode (shown once): <b>{created.passcode}</b><br />
      <Button size="sm" variant="outline-primary" className="me-3"
        onClick={() => navigator.clipboard.writeText(`${location.origin}/join/${created.roomId}#${created.passcode}`)
          .then(() => setCopied(created.roomId)).catch(() => setError('Could not copy the link'))}>
        {copied === created.roomId ? 'Link copied' : 'Copy invitation link'}</Button>
      <Link to={`/room/${created.roomId}`}>Enter room</Link></Alert>}
    <Form onSubmit={join} className="panel mt-4" style={{ maxWidth: 440 }}>
      <h5>Join a room</h5>
      <Form.Control name="roomId" placeholder="Room ID" aria-label="Room ID" required className="mb-2" />
      <Form.Control name="passcode" type="password" placeholder="Passcode" aria-label="Passcode" required className="mb-2" />
      <Button type="submit">Join room</Button>
    </Form>
    {[['Created rooms', true], ['Joined rooms', false]].map(([title, mine]) => {
      const list = data?.rooms.filter(r => r.isHost === mine) ?? [];
      return (<section key={title} className="mt-4"><h5>{title}</h5>
        {!list.length && <p className="text-muted">No rooms yet.</p>}
        {list.map(r => <div key={r.id} className="panel mb-2">
          {new Date(r.createdAt).toLocaleString()} · {r.status} ·{' '}
          {r.status === 'ended' ? <Link to={`/report/${r.id}/me`}>My report</Link> : <Link to={`/room/${r.id}`}>Open</Link>}
          {r.status === 'ended' && r.isHost && <Link className="ms-3" to={`/report/${r.id}/overall`}>Overall report</Link>}
        </div>)}
      </section>);
    })}
  </>);
}

function App() {
  const [signedIn, setSignedIn] = useState(Boolean(sessionStorage.token));
  useEffect(() => { if (signedIn) api('/settings').then(savePrefs).catch(() => {}); }, [signedIn]);
  const logout = () => { sessionStorage.clear(); location.assign('/'); };
  return (<Container className="py-4">
    {!signedIn ? <Landing><Login onDone={() => setSignedIn(true)} /></Landing> : <BrowserRouter>
      <nav className="d-print-none d-flex flex-wrap gap-2 align-items-center justify-content-between mb-4"><span className="d-flex gap-3"><Link to="/">Dashboard</Link><Link to="/profile">Profile</Link><Link to="/settings">Settings</Link></span><Button size="sm" variant="outline-secondary" onClick={logout}>Log out</Button></nav>
      <Routes><Route path="/" element={<Dashboard />} /><Route path="/join/:roomId" element={<Join />} />
        <Route path="/profile" element={<Profile />} /><Route path="/settings" element={<Settings onLogout={logout} />} />
        <Route path="/room/:roomId" element={<Room />} />
        <Route path="/report/:roomId/:kind" element={<Report />} /><Route path="*" element={<p>Page not found</p>} /></Routes>
    </BrowserRouter>}
  </Container>);
}
createRoot(document.getElementById('root')).render(<App />);

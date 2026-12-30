import { useEffect, useState } from 'react';
import { Alert, Button, Form, Image } from 'react-bootstrap';
import { api } from './api.js';
import { prefs, savePrefs } from './prefs.js';
import Loading from './Loading.jsx';

export function Profile() {
  const [data, setData] = useState(), [message, setMessage] = useState('');
  useEffect(() => { api('/users/me').then(setData).catch(e => setMessage(e.message)); }, []);
  if (!data) return message ? <p>{message}</p> : <Loading />;
  const { user, stats } = data;
  const save = e => { e.preventDefault();
    api('/users/me', 'PATCH', Object.fromEntries(new FormData(e.target))).then(() => setMessage('Saved')).catch(x => setMessage(x.message)); };
  return (<div style={{ maxWidth: 500 }}>
    {user.picture && <Image src={user.picture} roundedCircle width={80} referrerPolicy="no-referrer" alt="Profile" />}
    <h4>{user.name}</h4>
    <p>{user.email}<br />User ID: {user._id}<br />Member since {new Date(user.createdAt).toLocaleDateString()}</p>
    <p>{stats.created} rooms created · {stats.joined} joined · {stats.attended} sessions attended</p>
    <Form onSubmit={save}>
      {['institution', 'course'].map(f => <Form.Group key={f} controlId={f} className="mb-2">
        <Form.Label className="text-capitalize">{f} (optional)</Form.Label><Form.Control name={f} defaultValue={user[f]} maxLength={100} /></Form.Group>)}
      <Button type="submit">Save</Button> {message}
    </Form>
  </div>);
}

export function Settings({ onLogout }) {
  const [settings, setSettings] = useState(prefs()), [devices, setDevices] = useState([]), [error, setError] = useState('');
  useEffect(() => {
    const sync = () => setSettings(prefs());
    addEventListener('prefs', sync);
    return () => removeEventListener('prefs', sync);
  }, []);
  const listDevices = () => navigator.mediaDevices.enumerateDevices().then(setDevices);
  useEffect(() => { listDevices(); }, []);
  const allow = () => navigator.mediaDevices.getUserMedia({ video: true, audio: true })
    .then(s => { s.getTracks().forEach(t => t.stop()); listDevices(); }).catch(() => setError('Permission denied'));
  const change = patch => api('/settings', 'PATCH', patch).then(s => { savePrefs(s); setSettings(s); }).catch(e => setError(e.message));
  const remove = () => api('/users/me', 'DELETE').then(onLogout).catch(e => setError(e.message));
  const [confirming, setConfirming] = useState(false);
  return (<div style={{ maxWidth: 500 }}>
    <h4>Settings</h4>{error && <Alert variant="danger">{error}</Alert>}
    {[['videoinput', 'Camera'], ['audioinput', 'Microphone']].map(([kind, label]) => <Form.Group key={kind} controlId={kind} className="mb-2">
      <Form.Label>{label}</Form.Label>
      <Form.Select defaultValue={localStorage.getItem(kind) ?? ''} key={devices.length} onChange={e => localStorage.setItem(kind, e.target.value)}>
        <option value="">Default</option>
        {devices.filter(d => d.kind === kind && d.label).map(d => <option key={d.deviceId} value={d.deviceId}>{d.label}</option>)}
      </Form.Select></Form.Group>)}
    <Button size="sm" variant="outline-primary" onClick={allow}>Show my devices</Button>
    {[['videoQuality', 'Video quality', ['low', 'medium', 'high']], ['theme', 'Theme', ['light', 'dim', 'dark']]].map(([key, label, options]) =>
      <Form.Group key={key} controlId={key} className="mt-2"><Form.Label>{label}</Form.Label>
        <Form.Select value={settings[key]} onChange={e => change({ [key]: e.target.value })}>
          {options.map(o => <option key={o}>{o}</option>)}</Form.Select></Form.Group>)}
    <Form.Check className="mt-3" type="switch" id="aiEnabled" label="Offer AI analysis in my rooms (consent is still asked each time)"
      checked={settings.aiEnabled ?? true} onChange={e => change({ aiEnabled: e.target.checked })} />
    <Form.Check className="mt-2" type="switch" id="notifications" label="Show pop-up notifications for new alerts (this browser)"
      defaultChecked={(localStorage.getItem('notifications') ?? 'on') === 'on'}
      onChange={e => localStorage.setItem('notifications', e.target.checked ? 'on' : 'off')} />
    <h5 className="mt-4">Privacy and data</h5>
    <p>Video is not recorded by this app. Derived results, alerts and reports are removed automatically after 90 days, or sooner if you delete your account. Room and consent records are kept until then.</p>
    {!confirming ? <Button variant="outline-danger" onClick={() => setConfirming(true)}>Delete account</Button>
      : <Alert variant="danger">This permanently deletes your profile, results and reports, and ends your live rooms.{' '}
        <Button variant="danger" size="sm" onClick={remove}>Delete permanently</Button>{' '}
        <Button variant="secondary" size="sm" onClick={() => setConfirming(false)}>Cancel</Button></Alert>}
  </div>);
}

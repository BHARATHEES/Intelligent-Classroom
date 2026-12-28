import { useEffect, useState } from 'react';
import { Table } from 'react-bootstrap';
import { api } from './api.js';

const STATUS = { active: 'Active', no_consent: 'No consent', no_recent_data: 'No recent data', unavailable: 'Unavailable' };

export default function Monitor({ roomId }) {
  const [rows, setRows] = useState([]), [error, setError] = useState('');
  useEffect(() => {
    const load = () => api(`/rooms/${roomId}/monitor`).then(r => { setRows(r); setError(''); }).catch(e => setError(e.message));
    load();
    const timer = setInterval(load, 3000);
    return () => clearInterval(timer);
  }, [roomId]);
  return (<section className="mt-3">
    <h5>Live monitoring</h5>
    {error && <p className="text-danger">{error}</p>}
    <Table responsive bordered size="sm">
      <thead><tr>{['Name', 'AI status', 'Face', 'Head', 'Expression', 'Gestures', 'Alerts'].map(h => <th key={h}>{h}</th>)}</tr></thead>
      <tbody>{rows.map(r => <tr key={r.userId}>
        <td>{r.name}</td><td>{r.cameraOff ? 'Camera off' : STATUS[r.status]}</td>
        <td>{r.status === 'active' ? (r.faceDetected ? 'Yes' : 'No') : '–'}</td>
        <td>{r.direction ?? '–'}</td><td>{r.expression ?? '–'}</td>
        <td>{r.gestures?.join(', ').replaceAll('_', ' ') || '–'}</td><td>{r.alertCount}</td>
      </tr>)}</tbody>
    </Table>
    <p className="text-muted small">Automated estimates, delayed by a few seconds. Do not use them alone to judge a student.</p>
  </section>);
}

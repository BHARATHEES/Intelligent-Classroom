import { useEffect, useState } from 'react';
import { useParams } from 'react-router-dom';
import { Button, Card, Col, ProgressBar, Row, Table } from 'react-bootstrap';
import { api } from './api.js';
import Loading from './Loading.jsx';

const label = s => s.replaceAll('_', ' ');

function Stat({ title, value }) {
  return (<Col xs={6} md={3}><Card body className="h-100 text-center">
    <div className="text-muted small">{title}</div><div className="fs-3">{value}</div></Card></Col>);
}

// Horizontal bars showing each item's share of the total.
function Bars({ title, counts, unit = 'samples' }) {
  const items = Object.entries(counts ?? {}).sort((a, b) => b[1] - a[1]);
  const total = items.reduce((s, [, n]) => s + n, 0);
  return (<Col md={6}><Card body className="h-100"><h6>{title}</h6>
    {!items.length && <p className="text-muted">No data</p>}
    {items.map(([name, n]) => <div key={name} className="mb-2">
      <div className="d-flex justify-content-between small"><span className="text-capitalize">{label(name)}</span><span>{n} {unit}</span></div>
      <ProgressBar now={(100 * n) / total} aria-label={name} /></div>)}
  </Card></Col>);
}

export default function Report() {
  const { roomId, kind } = useParams();
  const [data, setData] = useState(), [error, setError] = useState('');
  useEffect(() => { setData(); api(`/reports/rooms/${roomId}/${kind}`).then(setData).catch(e => setError(e.message)); }, [roomId, kind]);
  if (!data) return error ? <p>{error}</p> : <Loading text="Preparing your report…" />;
  const mine = kind === 'me';
  const score = mine ? data.engagement.score : data.indicator;
  const coverage = mine ? data.engagement.coverage : data.coverage;
  const timeline = (data.timeline ?? []).filter(t => t.score !== null);
  return (<>
    <div className="d-flex justify-content-between align-items-start">
      <div><h4>{mine ? `Report: ${data.meta.name ?? 'you'}` : 'Classroom report'}</h4>
        <p className="text-muted">Host: {data.meta.host ?? 'deleted account'} · {new Date(data.meta.startedAt).toLocaleString()} · Room {roomId}</p></div>
      <Button variant="outline-secondary" className="d-print-none" onClick={() => window.print()}>Print / Save PDF</Button>
    </div>
    <Row className="g-3 mb-3">
      <Stat title="Engagement indicator" value={score ?? 'Insufficient'} />
      <Stat title="Duration" value={`${Math.floor(data.durationSeconds / 60)}m ${data.durationSeconds % 60}s`} />
      <Stat title="Analysis success" value={coverage == null ? '–' : `${Math.round(coverage * 100)}%`} />
      {mine ? <Stat title="Alerts" value={data.alerts.length} /> : <Stat title="Analysed" value={`${data.analysed} of ${data.totalParticipants}`} />}
    </Row>
    {!mine && data.status !== 'ok' && <p>Class results need at least 3 analysed participants, to protect individual privacy.</p>}
    <Row className="g-3 mb-3">
      <Bars title="Expression predictions" counts={data.expressions} />
      <Bars title="Head direction" counts={data.headDirections} />
      <Bars title="Gestures" counts={data.gestures} unit="times" />
      <Bars title="Alerts" counts={mine ? data.alerts.reduce((t, a) => ({ ...t, [a.type]: (t[a.type] ?? 0) + 1 }), {}) : data.alertSummary} unit="alerts" />
    </Row>
    <Card body className="mb-3"><h6>Indicator by minute</h6>
      {!timeline.length ? <p className="text-muted">Not enough data</p> : <Table size="sm"><tbody>
        {timeline.map(t => <tr key={t.minute}><td style={{ width: 90 }}>Minute {t.minute + 1}</td>
          <td className="align-middle"><ProgressBar now={t.score} aria-label={`Minute ${t.minute + 1}`} /></td><td style={{ width: 50 }}>{t.score}</td></tr>)}
      </tbody></Table>}
    </Card>
    <p className="small text-muted">The indicator is 50% face visibility and 50% forward head direction. Expressions are predictions and are not part of it.
      These estimates do not measure attention, emotion or ability.</p>
  </>);
}

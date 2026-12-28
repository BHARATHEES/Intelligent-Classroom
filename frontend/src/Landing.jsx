import { Card, Col, Row } from 'react-bootstrap';

const FEATURES = [
  ['Live classroom', 'Video, audio and chat for up to 10 people, including the host.'],
  ['Expressions and gestures', 'Predicts facial expressions and detects head direction, hand raises, waves and nods.'],
  ['Alerts and reports', 'Live alerts for the host, a private report for each participant and a class summary.'],
];
const STEPS = ['Sign in with Google and create or join a room.', 'Allow your camera and choose whether to consent to AI analysis.',
  'Attend the session. After the host ends it, open your report.'];

export default function Landing({ children }) {
  return (<>
    <header className="text-center py-4">
      <h1 className="h2">Intelligent Student Engagement and Behaviour Assessment System</h1>
      <p className="lead">Using facial expressions and dynamic gesture analysis</p>
      <div className="d-flex justify-content-center">{children}</div>
    </header>
    <Row className="g-3">{FEATURES.map(([title, text]) => <Col md={4} key={title}>
      <Card body className="h-100"><h2 className="h5">{title}</h2>{text}</Card></Col>)}</Row>
    <h2 className="h4 mt-4">How it works</h2>
    <ol>{STEPS.map(s => <li key={s}>{s}</li>)}</ol>
    <h2 className="h4">AI analysis and privacy</h2>
    <p>Each person’s camera is analysed in their own browser, only with their consent. Video for the call passes through LiveKit. This app does not record it, and only derived results are saved.</p>
    <p>Results are automated estimates that can be wrong. They do not measure attention, emotion or ability.</p>
  </>);
}

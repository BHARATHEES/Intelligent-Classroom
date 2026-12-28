import { Spinner } from 'react-bootstrap';

export default function Loading({ text = 'Loading…' }) {
  return (<div className="d-flex align-items-center gap-2 my-3" role="status"><Spinner animation="border" size="sm" />{text}</div>);
}

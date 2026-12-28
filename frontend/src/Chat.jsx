import { useState } from 'react';
import { Button, Form } from 'react-bootstrap';

export default function Chat({ messages, onSend }) {
  const [text, setText] = useState('');
  const send = e => { e.preventDefault(); if (text.trim()) { onSend(text); setText(''); } };
  return (<section className="mt-3" style={{ maxWidth: 480 }}>
    <h5>Classroom chat</h5>
    <div className="border rounded p-2 mb-2" style={{ height: 180, overflowY: 'auto' }} aria-live="polite">
      {!messages.length && <span className="text-muted">No messages yet. Chat is not saved.</span>}
      {messages.map((m, i) => <div key={i}><b>{m.name}:</b> {m.text}</div>)}
    </div>
    <Form onSubmit={send} className="d-flex gap-2">
      <Form.Control value={text} onChange={e => setText(e.target.value)} maxLength={500} placeholder="Message" aria-label="Message" />
      <Button type="submit" size="sm">Send</Button>
    </Form>
  </section>);
}

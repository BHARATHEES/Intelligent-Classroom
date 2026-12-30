import { Button, Card, Form } from 'react-bootstrap';

// The username and password box is a placeholder for later: it is disabled and sends nothing.
export default function Landing({ children }) {
  return (<div className="hero landing text-center">
    <header>
      <h1 className="h2">Intelligent Student Engagement and Behaviour Assessment System</h1>
      <p className="lead mb-0">Using facial expressions and dynamic gesture analysis</p>
    </header>
    <Card body className="login-box text-start">
      <Form.Control disabled placeholder="Username" aria-label="Username" className="mb-2" />
      <Form.Control disabled type="password" placeholder="Password" aria-label="Password" className="mb-3" />
      <Button disabled className="w-100">Login</Button>
      <p className="small text-muted text-center mt-2 mb-0">Coming soon. Please sign in with Google below.</p>
    </Card>
    <div>
      <div className="d-flex justify-content-center">{children}</div>
      <p className="small opacity-75 mt-3 mb-0">AI analysis runs only with your consent. Video is not recorded by this app.</p>
    </div>
  </div>);
}

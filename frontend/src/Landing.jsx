import { Button, Form } from 'react-bootstrap';

// Username login is display-only for now: the fields are disabled and send nothing.
export default function Landing({ children }) {
  return (<div className="signin">
    <div className="signin-card">
      <div className="d-flex justify-content-center align-items-center mb-3">
        <span className="logo">IC</span><h1 className="h4 mb-0">Intelligent Classroom</h1>
      </div>
      <h2 className="h4 text-center signin-accent mb-4">Hi, Welcome Back!</h2>
      <Form.Group controlId="username" className="mb-3">
        <Form.Label>Username</Form.Label><Form.Control disabled placeholder="Enter your email" />
      </Form.Group>
      <Form.Group controlId="password" className="mb-4">
        <Form.Label>Password</Form.Label><Form.Control disabled type="password" placeholder="Enter your password" />
      </Form.Group>
      <Button disabled className="signin-button w-100">Login</Button>
      <p className="small text-muted text-center mt-2 mb-1">Username login is coming soon. Please use Google.</p>
      <p className="text-center mb-2">Or</p>
      <div className="d-flex justify-content-center">{children}</div>
    </div>
    <p className="small text-muted text-center mt-3 mb-0">AI analysis runs only with your consent. Video is not recorded by this app.</p>
  </div>);
}

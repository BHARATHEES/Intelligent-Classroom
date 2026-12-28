# Intelligent classroom: AI core (first stage)
Intelligent Student Engagement and Behaviour Assessment System Using Facial Expressions and Dynamic Gesture Analysis

Run tests: `npm install && npm test`
## Still to build
- [x] Backend core: Google login, rooms (hashed passcode, 10 limit), consent, observation storage
- [x] Alerts (polled) and individual/overall reports
- [ ] Backend: Socket.IO alerts and chat, camera/AI-unavailable alerts, separate session/participant/settings models, profile and dashboard APIs
- [ ] LiveKit token endpoint and classroom UI, Socket.IO events
- [ ] Consent records, observation API, alerts, reports
- [x] React pages (login, rooms, preview, consent, alerts, reports); NOT yet run in a real browser
- [x] LiveKit video, audio and in-call chat (needs testing with real keys)
- [x] Expression (@vladmandic/face-api, MIT, weights in frontend/public/models) and hand gestures (MediaPipe); test in a real browser
- [x] Host live monitoring table
- [x] Profile and settings pages, account deletion
- [x] Report cards, bars, timeline and print view
- [ ] Notifications, data expiry
- [x] Dynamic gestures: wave, nod, head shake (thresholds need tuning on real users)
- [x] Responsive layout (widths checked with mock data; real phones untested)
- [ ] Calibrate head pose on a webcam; Web Worker; profile, settings and history pages; styling
- [ ] Expression model (check licence), hand gestures, remaining tests and docs

## Run the backend
Needs Node 22. `cd backend && npm install`, copy `.env.example` to `.env`, fill it in, then `npm start`.
Tests need a disposable local MongoDB (the test database is dropped): `npm test`.
API base `/api/v1`: POST auth/google; GET auth/me; POST rooms; POST rooms/:id/{join,leave,start,end,observations}; GET rooms/:id/participants; PUT rooms/:id/consent

Also: GET api/v1/rooms/:id/alerts, reports/rooms/:id/me, reports/rooms/:id/overall (hidden below 3 analysed participants).

## Run the frontend
`cd frontend && npm install`, copy `.env.example` to `.env.local`, set the Google client ID, `npm run dev` (backend running on port 4000).

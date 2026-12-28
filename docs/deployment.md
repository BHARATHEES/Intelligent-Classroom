# Deployment (Render backend, Vercel frontend)
Backend on Render (Web Service): Root Directory EMPTY (the backend imports frontend/src/ai),
build `cd backend && npm install`, start `cd backend && npm start`.
Variables: NODE_VERSION=22, MONGODB_URI, JWT_SECRET, GOOGLE_CLIENT_ID, CLIENT_ORIGIN, LIVEKIT_URL, LIVEKIT_API_KEY, LIVEKIT_API_SECRET.
Frontend on Vercel: Root Directory `frontend`, preset Vite, variable VITE_GOOGLE_CLIENT_ID.
Put the Render address in frontend/vercel.json. Add the Vercel address to Google Authorised JavaScript origins.

Netlify instead of Vercel: Base directory `frontend` (netlify.toml sets build and publish), variable VITE_GOOGLE_CLIENT_ID, and put the Render address in frontend/netlify.toml.

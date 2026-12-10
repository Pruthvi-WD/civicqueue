# CIVICQUEUE — Smart Multilingual Municipal Queue Automation & Civic Services System

**Tagline:** *Your City. Your Services. Your Turn.*  
**Initial Deployment Profile:** Davangere City Corporation, Railway Station Opposite, Old PB Road, Davangere, Karnataka – 577002, India *(engineering college mini-project prototype; not an official government portal)*.

## Key Features
- **Multilingual UI (`en`, `hi`, `kn`)**: Complete English, Hindi, and Kannada dictionaries in `src/locales/` with header selector and database persistence.
- **Email OTP Citizen Verification**: Cryptographic 6-digit OTPs (5-minute expiry, attempt limits, resend cooldown) via Nodemailer SMTP or Development Mailbox fallback when SMTP is unconfigured.
- **Least-Busy-Counter Routing**: Assigns tokens (`DCC-<DEPT>-<001>`) using projected workload minutes rather than raw queue count alone.
- **Fair Priority Queue Scheduling**: Verified Senior Citizens (`age >= 60`), Differently-Abled citizens (privacy-conscious, no medical document uploads), and staff-verified Emergency cases, rotated fairly (max 2 consecutive priority calls then 1 general turn, plus 45-minute max wait safeguard).
- **Live Queue & ESP32 IoT Integration**: Socket.IO real-time updates, in-browser ESP32 OLED + Web Speech API monitor, Arduino ESP32 firmware (`iot/esp32/civicqueue_node.ino`), and Node CLI simulator (`iot/simulation/simulator.ts`).
- **Google Maps Platform Integration**: Interactive Davangere City Corporation map (`@vis.gl/react-google-maps` + Places API New `Place.searchByText`), directions links, and click-to-pin civic issue coordinate picker.
- **Civic Issue Reporting & Verified Rewards**: Photo uploads (strict MIME/size validation), geolocation/map pin, admin verification/rejection, and audited reward points.

## Local Setup (Windows / Linux / VS Code)
1. **Install dependencies** (Node.js 22+ recommended):
   ```bash
   npm install
   ```
2. **Configure environment variables**:
   Copy `.env.example` to `.env`:
   - `VITE_GOOGLE_MAPS_API_KEY`: Optional browser key for Google Maps. In Google Cloud, enable the Maps JavaScript API and Places API (New), enable billing, and allow the app's HTTP referrers (for local development, `http://localhost:3000/*`). Restart the dev server after setting the key. Without it, an interactive OpenStreetMap fallback is shown and civic issue pin selection remains available.
   - `VITE_FIREBASE_API_KEY`, `VITE_FIREBASE_AUTH_DOMAIN`, `VITE_FIREBASE_PROJECT_ID`, `VITE_FIREBASE_APP_ID`: Firebase web app settings. In Firebase Console, create a web app, enable Google under Authentication → Sign-in method, and add `localhost` under Authentication → Settings → Authorized domains. Google sign-in matches an existing verified citizen email or active staff email; it does not create/authorize municipal staff accounts.
   - `FIREBASE_SERVICE_ACCOUNT_JSON` (or `GOOGLE_APPLICATION_CREDENTIALS`) and `FIREBASE_PROJECT_ID`: server-side Firebase Admin credentials used to verify Firebase ID tokens. Keep service-account keys private; do not put them in browser variables or commit them.
   - `SMTP_HOST`, `SMTP_PORT`, `SMTP_USER`, `SMTP_PASS`, `SMTP_FROM`: SMTP credentials and a sender address for real Nodemailer OTP & reminder emails (leave unset to use the clearly labelled Development Mailbox mode).
   - `SMS_PROVIDER`, `SMS_API_KEY`: Optional SMS gateway credentials (defaults to Email-Only Demo Mode).
   - `SESSION_SECRET`: use at least 32 random characters; do not use the development fallback in production.
   - `IOT_DEVICE_SECRET`: use a unique secret of at least 32 characters in production.
   - `ADMIN_BOOTSTRAP_PASSCODE`: set a private passcode of at least 16 characters before first production startup.
   - `DATA_DIR` and `UPLOADS_DIR`: optional writable paths for the SQLite file and uploaded report photos.
3. **Run development server**:
   ```bash
   npm run dev
   ```
   Open `http://localhost:3000`.
4. **Run unit tests**:
   ```bash
   npm test
   ```
5. **Run ESP32 IoT Simulator (optional)**:
   ```bash
   npx tsx iot/simulation/simulator.ts
   ```

## Database & Production Deployment
- The current backend uses Node's SQLite driver. By default, its database file is `data/civicqueue.sqlite` in the application working directory; set `DATA_DIR` to move it. The checked-in MySQL schema and pool helper do not currently switch the application to MySQL.
- Firebase Authentication stores Google identity credentials and provider account data in Firebase. CivicQueue citizen/staff profiles, queue tokens, reports, and settings remain in the SQLite database; Firebase does not store those application records.
- SQLite and uploaded report photos are local files. For deployment, run one Node service (or container) on a host that provides a **persistent writable disk** and WebSocket support, and mount that disk for both `DATA_DIR` and `UPLOADS_DIR`. Without persistent storage, the database and photos can disappear when the instance restarts or is replaced. Run one app instance when using SQLite.
- A custom domain is not required: container hosts typically provide an HTTPS service URL on their own domain. Add that final hostname (without `https://`) to Firebase Authentication's Authorized domains after the host assigns it. Firebase Hosting alone is not sufficient because CivicQueue also needs its Express API, SQLite storage, uploads, and Socket.IO server.
- The `VITE_FIREBASE_*` and `VITE_GOOGLE_MAPS_API_KEY` settings are public browser configuration and must be available at **Vite build time** (Docker build arguments or the host's build environment); Firebase Admin credentials and other secrets are runtime environment values.
- Production startup requires strong `SESSION_SECRET`, `IOT_DEVICE_SECRET`, and `ADMIN_BOOTSTRAP_PASSCODE` values, Firebase Admin credentials, and SMTP host/login/from-address settings. Configure these using the hosting provider's secret/environment-variable manager. Do not use the local Development Mailbox in production.
- For a free presentation deployment on Render, push this project to a Git repository and create a Blueprint from that repo using `render.yaml`. It uses Render's free web-service plan and the generated `onrender.com` URL; no custom domain is needed. Free Render services have an ephemeral filesystem: SQLite records and uploaded photos are erased when the service spins down, restarts, or redeploys. The app can take about a minute to wake after 15 minutes without traffic. Render also blocks outbound SMTP on ports 25, 465, and 587, so the Blueprint uses port 2525; configure an SMTP provider and verified sender that support that port. Free-tier usage limits apply. See [Render's free-instance limitations](https://render.com/docs/free).
- After the first Render deploy, add the generated hostname to Firebase Authentication's Authorized domains. If you change any `VITE_FIREBASE_*` build variables afterward, trigger a new deploy so the frontend picks them up.
- Build and run the container locally:
  ```bash
  docker build --build-arg VITE_FIREBASE_API_KEY=<web-api-key> --build-arg VITE_FIREBASE_AUTH_DOMAIN=<project>.firebaseapp.com --build-arg VITE_FIREBASE_PROJECT_ID=<project-id> --build-arg VITE_FIREBASE_APP_ID=<web-app-id> -t civicqueue .
  docker run --rm -p 3000:3000 -e NODE_ENV=production -e DATA_DIR=/var/data -e UPLOADS_DIR=/var/data/uploads -v civicqueue-data:/var/data civicqueue
  ```
  Supply the required production secrets and SMTP/Firebase variables through your deployment environment before starting the production container.

## First-Time Staff & Evaluation Credentials
- **Super Admin Setup**: Visit Staff Portal (`/admin-login`). When no Super Admin exists yet, the UI displays a one-time setup form to create the primary Super Admin account securely.
- **Sample Citizen Account**: `ananya.rao@davangere.example` / `CitizenDemo1` (or register a new citizen and inspect the Development Mailbox OTP).

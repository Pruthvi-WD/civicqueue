# CivicQueue System Architecture

## Overview
CivicQueue follows a modular client-server-IoT architecture designed for municipal public offices (configured initially for Davangere City Corporation, Karnataka):

1. **Frontend (`src/`)**: React 19 + TypeScript + Vite + Tailwind CSS SPA with centralized JSON localization (`src/locales/en.json`, `hi.json`, `kn.json`), Socket.IO client subscription, and `@vis.gl/react-google-maps` integration.
2. **Backend (`server.ts`, `backend/`)**: Node.js + Express + Socket.IO server hosting REST APIs, cryptographic 6-digit email OTP verification, role-based staff authentication (`super_admin`, `department_admin`, `counter_operator`, `supervisor`), least-busy-counter assignment, fair priority queue scheduling, reminder scheduling, and photo upload confinement.
3. **Relational SQL Layer (`database/` & `backend/db/`)**:
   - Normalized 20-table MySQL DDL (`database/schema.sql`) and seed data (`database/seed.sql`).
   - Built-in Node 22 `node:sqlite` driver (`backend/db/database.ts`) enabling zero-dependency preview execution with identical relational tables, transactions, and indexes, plus `mysql2` pool adapter (`backend/db/mysqlPool.ts`).
4. **IoT Display & Audio (`iot/esp32/`, `iot/simulation/`)**: Authenticated ESP32 nodes (`X-Device-Id`, `X-Device-Key`) polling `/api/iot/display` and sending heartbeats to `/api/iot/heartbeat`, paired with a live browser Web Speech API + simulated OLED feed on `/live-queue`.

# CivicQueue API Documentation

All mutating requests (`POST`, `PUT`, `DELETE`) require `X-Requested-With: CivicQueue` (automatically attached by `src/services/api.ts`) except `/api/iot/*` endpoints authenticated via `X-Device-Id` and `X-Device-Key`.

## Citizen Auth & OTP
- `POST /api/auth/register` — Register citizen and dispatch hashed 6-digit email OTP (5-min TTL).
- `POST /api/auth/verify-email` — Verify OTP (max 5 attempts) and issue `HttpOnly` session cookie.
- `POST /api/auth/resend-otp` — Resend OTP with 45-second cooldown.
- `POST /api/auth/login` / `POST /api/auth/logout` / `GET /api/auth/me`
- `POST /api/auth/forgot-password` / `POST /api/auth/reset-password`

## Municipal Catalog & Queue Operations
- `GET /api/departments` — List active municipal departments.
- `GET /api/services` — List services with localized names, descriptions, and document checklists.
- `GET /api/slots?serviceId=&date=` — Compute slot availability respecting holidays and schedule overrides.
- `POST /api/tokens` — Transactional token booking (`DCC-<DEPT>-<SEQ>`) + least-busy-counter routing.
- `POST /api/tokens/:id/cancel` — Cancel active waiting token.
- `GET /api/queue/status` — Live queue snapshot for public display & Socket.IO sync.
- `POST /api/queue/next` — Staff endpoint executing fair priority scheduling + IoT OLED broadcast.
- `POST /api/queue/:id/recall` / `complete` / `skip` / `transfer`

## Civic Issue Reports & Rewards
- `POST /api/civic-reports` — Multipart upload (max 3 JPG/PNG/WEBP images <= 3MB) with coordinates.
- `GET /api/civic-reports/my` — Citizen report history.
- `PUT /api/admin/civic-reports/:id/status` — Staff verification/resolution/rejection; awards reward points once on verification.

## IoT ESP32 Endpoints
- `POST /api/iot/heartbeat` — Authenticated device heartbeat (`X-Device-Id`, `X-Device-Key`).
- `GET /api/iot/display` — Returns 4-line SSD1306 OLED payload + speech string.

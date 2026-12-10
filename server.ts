import 'dotenv/config';
import express from 'express';
import http from 'node:http';
import path from 'node:path';
import fs from 'node:fs';
import helmet from 'helmet';
import { Server as SocketServer } from 'socket.io';
import { createServer as createViteServer } from 'vite';
import { getDb } from './backend/db/database.ts';
import { createApiRouter } from './backend/routes/api.ts';
import { startReminderScheduler } from './backend/services/notificationService.ts';
import { SESSION_COOKIE_NAME, parseCookies, verifySessionToken } from './backend/utils/security.ts';

async function bootstrapServer() {
  if (process.env.NODE_ENV === 'production') {
    const required = [
      ['SESSION_SECRET', process.env.SESSION_SECRET, 32],
      ['IOT_DEVICE_SECRET', process.env.IOT_DEVICE_SECRET, 32],
      ['ADMIN_BOOTSTRAP_PASSCODE', process.env.ADMIN_BOOTSTRAP_PASSCODE, 16],
    ] as const;
    const missing = required
      .filter(([, value, minLength]) => !value || value.length < minLength)
      .map(([name]) => `${name} (${name === 'SESSION_SECRET' || name === 'IOT_DEVICE_SECRET' ? '32' : '16'}+ characters)`);
    if (missing.length > 0) {
      throw new Error(`Missing or weak production environment values: ${missing.join(', ')}`);
    }
    if (!process.env.FIREBASE_SERVICE_ACCOUNT_JSON && !process.env.GOOGLE_APPLICATION_CREDENTIALS) {
      throw new Error(
        'Configure Firebase Admin with FIREBASE_SERVICE_ACCOUNT_JSON or GOOGLE_APPLICATION_CREDENTIALS.'
      );
    }
    if (
      !process.env.SMTP_HOST ||
      !process.env.SMTP_USER ||
      !process.env.SMTP_PASS ||
      !process.env.SMTP_FROM
    ) {
      throw new Error(
        'Configure SMTP_HOST, SMTP_USER, SMTP_PASS, and SMTP_FROM for production email verification.'
      );
    }
  }

  const app = express();
  if (process.env.NODE_ENV === 'production') {
    app.set('trust proxy', 1);
  }
  const server = http.createServer(app);
  const io = new SocketServer(server, {
    cors: {
      origin: true,
      credentials: true,
    },
  });

  const db = getDb();

  // Security headers tuned for Vite dev, Socket.IO, and Google Maps Platform JS API
  app.use(
    helmet({
      contentSecurityPolicy: false,
      crossOriginEmbedderPolicy: false,
      crossOriginOpenerPolicy: { policy: 'same-origin-allow-popups' },
    })
  );
  app.use(express.json({ limit: '2mb' }));
  app.use(express.urlencoded({ extended: true }));

  // Securely serve uploaded civic report images with path-traversal confinement
  const uploadsRoot = path.resolve(
    process.env.UPLOADS_DIR || path.join(process.cwd(), 'uploads')
  );
  if (!fs.existsSync(uploadsRoot)) {
    fs.mkdirSync(uploadsRoot, { recursive: true });
  }
  app.get('/uploads/reports/:filename', (req, res) => {
    const safeName = path.basename(String(req.params.filename || ''));
    const targetPath = path.resolve(uploadsRoot, 'reports', safeName);
    const reportsDir = path.resolve(uploadsRoot, 'reports') + path.sep;
    if (!targetPath.startsWith(reportsDir) || !fs.existsSync(targetPath)) {
      res.status(404).json({ error: 'Image not found.' });
      return;
    }
    res.sendFile(targetPath);
  });

  // Socket.IO room subscriptions based on verified HttpOnly session cookie (when present)
  io.on('connection', (socket) => {
    const cookies = parseCookies(socket.handshake.headers.cookie);
    const sessionToken = cookies[SESSION_COOKIE_NAME];
    if (sessionToken) {
      const payload = verifySessionToken(sessionToken);
      if (payload?.actorType === 'citizen') {
        socket.join(`citizen:${payload.sub}`);
      } else if (payload?.actorType === 'staff') {
        socket.join('staff');
      }
    }

    socket.on('join:queue', () => {
      socket.join('public_queue');
    });
  });

  app.use('/api', createApiRouter(db, io));

  const stopScheduler = startReminderScheduler(db, io);

  if (process.env.NODE_ENV !== 'production') {
    const vite = await createViteServer({
      server: {
        middlewareMode: true,
        hmr: process.env.DISABLE_HMR !== 'true',
      },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  const PORT = Number(process.env.PORT || 3000);
  server.listen(PORT, '0.0.0.0', () => {
    console.log(`CivicQueue server listening on http://0.0.0.0:${PORT}`);
  });

  const shutdown = () => {
    stopScheduler();
    server.close(() => process.exit(0));
  };
  process.on('SIGINT', shutdown);
  process.on('SIGTERM', shutdown);
}

bootstrapServer().catch((err) => {
  console.error('Fatal server startup error:', err);
  process.exit(1);
});

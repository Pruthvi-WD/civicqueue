import express, { Request, Response } from 'express';
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import multer from 'multer';
import { DatabaseSync } from 'node:sqlite';
import { Server as SocketServer } from 'socket.io';
import {
  AuthenticatedRequest,
  clearSessionCookie,
  createRateLimiter,
  createSessionToken,
  extractAuthToken,
  generateSixDigitOtp,
  hashOtp,
  hashPassword,
  requireAuth,
  requireCsrfHeader,
  requireStaffRole,
  setSessionCookie,
  StaffRole,
  verifyPassword,
  verifySessionToken,
} from '../utils/security.ts';
import {
  formatTokenNumber,
  normalizeIndianMobile,
  PriorityCategory,
  PriorityPolicyConfig,
  QueueCandidateToken,
  selectLeastBusyCounter,
  selectNextQueueToken,
  validateEmailFormat,
  validateIndianMobile,
  validatePasswordStrength,
} from '../services/queueEngine.ts';
import {
  buildDavangereDirectionsUrl,
  dispatchNotification,
  getDevMailbox,
  isSmsConfigured,
  isSmtpConfigured,
} from '../services/notificationService.ts';
import {
  broadcastTokenToIot,
  formatOledAndSpeechPayload,
  verifyDeviceCredentials,
} from '../services/iotService.ts';
import { getFirebaseAdminAuth } from '../services/firebaseAdmin.ts';

const UPLOADS_ROOT = path.resolve(
  process.env.UPLOADS_DIR || path.join(process.cwd(), 'uploads'),
  'reports'
);
if (!fs.existsSync(UPLOADS_ROOT)) {
  fs.mkdirSync(UPLOADS_ROOT, { recursive: true });
}

const ALLOWED_IMAGE_MIME = new Set(['image/jpeg', 'image/png', 'image/webp']);
const EXT_BY_MIME: Record<string, string> = {
  'image/jpeg': '.jpg',
  'image/png': '.png',
  'image/webp': '.webp',
};

const uploadStorage = multer.diskStorage({
  destination: (_req, _file, cb) => cb(null, UPLOADS_ROOT),
  filename: (_req, file, cb) => {
    const ext = EXT_BY_MIME[file.mimetype] || '.jpg';
    cb(null, `report-${Date.now()}-${crypto.randomBytes(6).toString('hex')}${ext}`);
  },
});

const uploadReportPhotos = multer({
  storage: uploadStorage,
  limits: {
    fileSize: 3 * 1024 * 1024,
    files: 3,
  },
  fileFilter: (_req, file, cb) => {
    if (!ALLOWED_IMAGE_MIME.has(file.mimetype)) {
      cb(new Error('Only JPG, PNG, and WEBP image files up to 3MB are permitted.'));
      return;
    }
    cb(null, true);
  },
});

function getSetting(db: DatabaseSync, key: string, fallback: string): string {
  const row = db
    .prepare('SELECT setting_value FROM system_settings WHERE setting_key = ?')
    .get(key) as { setting_value: string } | undefined;
  return row ? row.setting_value : fallback;
}

function setSetting(db: DatabaseSync, key: string, value: string): void {
  db.prepare(
    `INSERT INTO system_settings (setting_key, setting_value, updated_at)
     VALUES (?, ?, datetime('now'))
     ON CONFLICT(setting_key) DO UPDATE SET setting_value = excluded.setting_value, updated_at = datetime('now')`
  ).run(key, value);
}

function getPriorityPolicy(db: DatabaseSync): PriorityPolicyConfig {
  return {
    seniorMinAge: Number(getSetting(db, 'senior_min_age', '60')),
    maxConsecutivePriorityCalls: Number(getSetting(db, 'max_consecutive_priority', '2')),
    maxGeneralWaitGuardMin: Number(getSetting(db, 'max_general_wait_min', '45')),
  };
}

function logAudit(
  db: DatabaseSync,
  actorType: 'citizen' | 'staff' | 'system' | 'iot',
  actorId: number | null,
  action: string,
  entityType: string,
  entityId: string | number | null,
  details?: Record<string, unknown>
): void {
  db.prepare(
    'INSERT INTO audit_logs (actor_type, actor_id, action, entity_type, entity_id, details) VALUES (?, ?, ?, ?, ?, ?)'
  ).run(
    actorType,
    actorId,
    action,
    entityType,
    entityId !== null ? String(entityId) : null,
    details ? JSON.stringify(details) : null
  );
}

function computeSlotsForDate(
  openTime: string,
  closeTime: string,
  intervalMin: number
): string[] {
  const [oh, om] = openTime.split(':').map(Number);
  const [ch, cm] = closeTime.split(':').map(Number);
  const startMin = (oh || 10) * 60 + (om || 0);
  const endMin = (ch || 17) * 60 + (cm || 0);
  const slots: string[] = [];
  for (let m = startMin; m + intervalMin <= endMin; m += intervalMin) {
    const sh = String(Math.floor(m / 60)).padStart(2, '0');
    const sm = String(m % 60).padStart(2, '0');
    const eh = String(Math.floor((m + intervalMin) / 60)).padStart(2, '0');
    const em = String((m + intervalMin) % 60).padStart(2, '0');
    slots.push(`${sh}:${sm} - ${eh}:${em}`);
  }
  return slots;
}

function buildPublicQueueSnapshot(db: DatabaseSync) {
  const today = new Date().toISOString().slice(0, 10);

  const counters = db
    .prepare(
      `SELECT c.id, c.department_id, c.counter_number, c.label, c.status, c.supports_priority,
              d.code as dept_code, d.name_en as dept_name_en, d.name_hi as dept_name_hi, d.name_kn as dept_name_kn
       FROM counters c
       JOIN departments d ON d.id = c.department_id
       ORDER BY c.counter_number ASC`
    )
    .all() as Array<Record<string, unknown>>;

  const activeTokens = db
    .prepare(
      `SELECT t.id, t.token_number, t.department_id, t.service_id, t.counter_id, t.appointment_date,
              t.slot_label, t.daily_sequence, t.status, t.priority_category, t.priority_verified,
              t.estimated_wait_min, t.called_at, t.serving_started_at, t.created_at,
              d.code as dept_code, d.name_en as dept_name_en, d.name_hi as dept_name_hi, d.name_kn as dept_name_kn,
              s.name_en as service_name_en, s.name_hi as service_name_hi, s.name_kn as service_name_kn,
              ct.counter_number, ct.label as counter_label
       FROM tokens t
       JOIN departments d ON d.id = t.department_id
       JOIN services s ON s.id = t.service_id
       LEFT JOIN counters ct ON ct.id = t.counter_id
       WHERE t.appointment_date = ?
         AND t.status IN ('booked', 'waiting', 'priority_verified', 'called', 'serving')
       ORDER BY t.daily_sequence ASC`
    )
    .all(today) as Array<Record<string, unknown>>;

  const nowServing = activeTokens.filter(
    (t) => t.status === 'serving' || t.status === 'called'
  );
  const waiting = activeTokens.filter(
    (t) => t.status === 'waiting' || t.status === 'priority_verified' || t.status === 'booked'
  );

  const latestServing = nowServing[0];
  const oledPayload = latestServing
    ? formatOledAndSpeechPayload(
        String(latestServing.token_number),
        String(latestServing.counter_number || '01')
      )
    : null;

  return {
    date: today,
    counters,
    nowServing,
    waiting,
    oledPayload,
    policy: getPriorityPolicy(db),
    stats: {
      totalServing: nowServing.length,
      totalWaiting: waiting.length,
      priorityWaiting: waiting.filter((w) => w.priority_verified === 1).length,
    },
  };
}

export function createApiRouter(db: DatabaseSync, io: SocketServer): express.Router {
  const router = express.Router();
  router.use(requireCsrfHeader);

  const authRateLimiter = createRateLimiter(60_000, 20);
  const otpRateLimiter = createRateLimiter(60_000, 8);

  const emitQueueUpdate = () => {
    io.emit('queue:updated', buildPublicQueueSnapshot(db));
  };

  // ------------------------------------------------------------------
  // Health & Environment Modes
  // ------------------------------------------------------------------
  router.get('/health', (_req: Request, res: Response) => {
    res.json({
      ok: true,
      service: 'CivicQueue Davangere API',
      smtpConfigured: isSmtpConfigured(),
      smsConfigured: isSmsConfigured(),
    });
  });

  router.get('/dev/mailbox', (req: Request, res: Response) => {
    if (process.env.NODE_ENV === 'production' || isSmtpConfigured()) {
      res.status(404).json({ error: 'Development mailbox is unavailable in production.' });
      return;
    }
    const email = typeof req.query.email === 'string' ? req.query.email : undefined;
    res.json({
      mode: 'development_mailbox',
      messages: getDevMailbox(email),
    });
  });

  // ------------------------------------------------------------------
  // Citizen Authentication & OTP Verification
  // ------------------------------------------------------------------
  router.post('/auth/register', otpRateLimiter, async (req: Request, res: Response) => {
    try {
      const {
        firstName,
        lastName,
        age,
        mobile,
        email,
        password,
        confirmPassword,
        preferredLanguage,
      } = req.body as Record<string, unknown>;

      const fName = String(firstName || '').trim();
      const lName = String(lastName || '').trim();
      const cleanEmail = String(email || '').trim().toLowerCase();
      const rawMobile = String(mobile || '').trim();
      const pass = String(password || '');
      const confirmPass = String(confirmPassword || '');
      const numericAge = Number(age);
      const lang = ['en', 'hi', 'kn'].includes(String(preferredLanguage))
        ? String(preferredLanguage)
        : 'en';

      if (!fName || !lName) {
        res.status(400).json({ error: 'First name and last name are required.' });
        return;
      }
      if (!Number.isInteger(numericAge) || numericAge < 16 || numericAge > 120) {
        res.status(400).json({ error: 'Age must be between 16 and 120.' });
        return;
      }
      if (!validateIndianMobile(rawMobile)) {
        res.status(400).json({ error: 'Enter a valid 10-digit Indian mobile number (+91).' });
        return;
      }
      if (!validateEmailFormat(cleanEmail)) {
        res.status(400).json({ error: 'Enter a valid email address.' });
        return;
      }
      const passErr = validatePasswordStrength(pass);
      if (passErr) {
        res.status(400).json({ error: passErr });
        return;
      }
      if (pass !== confirmPass) {
        res.status(400).json({ error: 'Passwords do not match.' });
        return;
      }

      const normMobile = normalizeIndianMobile(rawMobile);
      const existingEmail = db
        .prepare('SELECT id, email_verified FROM citizens WHERE email = ?')
        .get(cleanEmail) as { id: number; email_verified: number } | undefined;

      if (existingEmail && existingEmail.email_verified === 1) {
        res.status(409).json({ error: 'An account with this email already exists.' });
        return;
      }

      const existingMobile = db
        .prepare('SELECT id FROM citizens WHERE mobile = ? AND email != ?')
        .get(normMobile, cleanEmail);
      if (existingMobile) {
        res.status(409).json({ error: 'This mobile number is already registered with another account.' });
        return;
      }

      const passwordHash = await hashPassword(pass);
      let citizenId: number;

      if (existingEmail && existingEmail.email_verified === 0) {
        db.prepare(
          `UPDATE citizens
           SET first_name = ?, last_name = ?, age = ?, mobile = ?, password_hash = ?, preferred_language = ?, updated_at = datetime('now')
           WHERE id = ?`
        ).run(fName, lName, numericAge, normMobile, passwordHash, lang, existingEmail.id);
        citizenId = existingEmail.id;
      } else {
        const result = db
          .prepare(
            `INSERT INTO citizens (first_name, last_name, age, mobile, email, password_hash, preferred_language, email_verified, mobile_verified, is_active)
             VALUES (?, ?, ?, ?, ?, ?, ?, 0, 0, 0)`
          )
          .run(fName, lName, numericAge, normMobile, cleanEmail, passwordHash, lang);
        citizenId = Number(result.lastInsertRowid);
        db.prepare(
          'INSERT OR IGNORE INTO notification_preferences (citizen_id, channel) VALUES (?, ?)'
        ).run(citizenId, 'email');
      }

      const otp = generateSixDigitOtp();
      const otpHashed = hashOtp(cleanEmail, otp);
      const expiresAt = new Date(Date.now() + 5 * 60_000).toISOString();
      const nowIso = new Date().toISOString();

      db.prepare("UPDATE otp_verifications SET consumed = 1 WHERE email = ? AND channel = 'email'").run(
        cleanEmail
      );
      db.prepare(
        `INSERT INTO otp_verifications (email, channel, otp_hash, attempts, max_attempts, expires_at, last_sent_at, consumed)
         VALUES (?, 'email', ?, 0, 5, ?, ?, 0)`
      ).run(cleanEmail, otpHashed, expiresAt, nowIso);

      const delivery = await dispatchNotification(db, io, {
        citizenId,
        toEmail: cleanEmail,
        toMobile: normMobile,
        preferredChannel: 'email',
        notificationType: 'email_otp',
        subject: 'CivicQueue Email Verification Code (Valid for 5 minutes)',
        body: `Hello ${fName},\n\nYour CivicQueue Davangere email verification OTP is: ${otp}\n\nThis code expires in 5 minutes. Do not share this code with anyone.`,
        devOtpCode: otp,
      });

      res.status(201).json({
        message: 'Registration initiated. Please verify the 6-digit OTP sent to your email.',
        email: cleanEmail,
        deliveryMode: delivery.deliveryMode,
        expiresInSec: 300,
      });
    } catch (err) {
      console.error('Register error:', err);
      res.status(500).json({ error: 'Unable to complete registration.' });
    }
  });

  router.post('/auth/verify-email', otpRateLimiter, (req: Request, res: Response) => {
    const cleanEmail = String(req.body?.email || '').trim().toLowerCase();
    const otp = String(req.body?.otp || '').trim();

    if (!cleanEmail || !/^\d{6}$/.test(otp)) {
      res.status(400).json({ error: 'Valid email and 6-digit OTP are required.' });
      return;
    }

    const record = db
      .prepare(
        `SELECT * FROM otp_verifications
         WHERE email = ? AND channel = 'email' AND consumed = 0
         ORDER BY id DESC LIMIT 1`
      )
      .get(cleanEmail) as Record<string, unknown> | undefined;

    if (!record) {
      res.status(400).json({ error: 'No active OTP found. Please request a new code.' });
      return;
    }

    if (Date.parse(String(record.expires_at)) < Date.now()) {
      db.prepare('UPDATE otp_verifications SET consumed = 1 WHERE id = ?').run(Number(record.id));
      res.status(400).json({ error: 'OTP has expired. Please request a new verification code.' });
      return;
    }

    const attempts = Number(record.attempts);
    const maxAttempts = Number(record.max_attempts);
    if (attempts >= maxAttempts) {
      db.prepare('UPDATE otp_verifications SET consumed = 1 WHERE id = ?').run(Number(record.id));
      res.status(429).json({ error: 'Maximum OTP attempts exceeded. Please request a new OTP.' });
      return;
    }

    const providedHash = hashOtp(cleanEmail, otp);
    const expectedHash = String(record.otp_hash);
    const match =
      providedHash.length === expectedHash.length &&
      crypto.timingSafeEqual(Buffer.from(providedHash), Buffer.from(expectedHash));

    if (!match) {
      db.prepare('UPDATE otp_verifications SET attempts = attempts + 1 WHERE id = ?').run(
        Number(record.id)
      );
      const remaining = maxAttempts - attempts - 1;
      res.status(400).json({
        error: `Invalid OTP code. ${remaining} attempt(s) remaining.`,
      });
      return;
    }

    db.prepare('UPDATE otp_verifications SET consumed = 1 WHERE id = ?').run(Number(record.id));
    db.prepare(
      "UPDATE citizens SET email_verified = 1, is_active = 1, updated_at = datetime('now') WHERE email = ?"
    ).run(cleanEmail);

    const citizen = db
      .prepare(
        'SELECT id, first_name, last_name, age, mobile, email, preferred_language, email_verified, reward_points FROM citizens WHERE email = ?'
      )
      .get(cleanEmail) as Record<string, unknown>;

    const session = createSessionToken({
      sub: Number(citizen.id),
      actorType: 'citizen',
      email: String(citizen.email),
    });
    setSessionCookie(req, res, session);
    logAudit(db, 'citizen', Number(citizen.id), 'email_verified', 'citizen', Number(citizen.id));

    res.json({
      message: 'Email verified successfully.',
      user: { ...citizen, actorType: 'citizen' },
    });
  });

  router.post('/auth/resend-otp', otpRateLimiter, async (req: Request, res: Response) => {
    const cleanEmail = String(req.body?.email || '').trim().toLowerCase();
    if (!validateEmailFormat(cleanEmail)) {
      res.status(400).json({ error: 'Enter a valid email address.' });
      return;
    }

    const citizen = db
      .prepare('SELECT id, first_name, mobile, email_verified FROM citizens WHERE email = ?')
      .get(cleanEmail) as Record<string, unknown> | undefined;

    if (!citizen) {
      res.status(404).json({ error: 'Account not found for this email.' });
      return;
    }
    if (citizen.email_verified === 1) {
      res.status(400).json({ error: 'Email is already verified. Please sign in.' });
      return;
    }

    const latest = db
      .prepare(
        "SELECT last_sent_at FROM otp_verifications WHERE email = ? AND channel = 'email' ORDER BY id DESC LIMIT 1"
      )
      .get(cleanEmail) as { last_sent_at: string } | undefined;

    if (latest) {
      const elapsedSec = (Date.now() - Date.parse(latest.last_sent_at)) / 1000;
      if (elapsedSec < 45) {
        res.status(429).json({
          error: `Please wait ${Math.ceil(45 - elapsedSec)} seconds before requesting a new OTP.`,
        });
        return;
      }
    }

    const otp = generateSixDigitOtp();
    const otpHashed = hashOtp(cleanEmail, otp);
    const expiresAt = new Date(Date.now() + 5 * 60_000).toISOString();

    db.prepare("UPDATE otp_verifications SET consumed = 1 WHERE email = ? AND channel = 'email'").run(
      cleanEmail
    );
    db.prepare(
      `INSERT INTO otp_verifications (email, channel, otp_hash, attempts, max_attempts, expires_at, last_sent_at, consumed)
       VALUES (?, 'email', ?, 0, 5, ?, ?, 0)`
    ).run(cleanEmail, otpHashed, expiresAt, new Date().toISOString());

    const delivery = await dispatchNotification(db, io, {
      citizenId: Number(citizen.id),
      toEmail: cleanEmail,
      toMobile: String(citizen.mobile),
      preferredChannel: 'email',
      notificationType: 'email_otp',
      subject: 'CivicQueue Verification OTP Resent (Valid 5 minutes)',
      body: `Hello ${citizen.first_name},\n\nYour new CivicQueue email verification OTP is: ${otp}\n\nThis code expires in 5 minutes.`,
      devOtpCode: otp,
    });

    res.json({
      message: 'A new 6-digit OTP has been sent.',
      deliveryMode: delivery.deliveryMode,
    });
  });

  router.post('/auth/login', authRateLimiter, async (req: Request, res: Response) => {
    const cleanEmail = String(req.body?.email || '').trim().toLowerCase();
    const password = String(req.body?.password || '');

    if (!cleanEmail || !password) {
      res.status(400).json({ error: 'Email and password are required.' });
      return;
    }

    const citizen = db
      .prepare('SELECT * FROM citizens WHERE email = ?')
      .get(cleanEmail) as Record<string, unknown> | undefined;

    if (!citizen || !(await verifyPassword(password, String(citizen.password_hash)))) {
      res.status(401).json({ error: 'Invalid email or password.' });
      return;
    }

    if (citizen.email_verified !== 1) {
      res.status(403).json({
        error: 'Please verify your email address via OTP before logging in.',
        requiresVerification: true,
        email: cleanEmail,
      });
      return;
    }

    const session = createSessionToken({
      sub: Number(citizen.id),
      actorType: 'citizen',
      email: String(citizen.email),
    });
    setSessionCookie(req, res, session);

    res.json({
      user: {
        id: citizen.id,
        first_name: citizen.first_name,
        last_name: citizen.last_name,
        age: citizen.age,
        mobile: citizen.mobile,
        email: citizen.email,
        preferred_language: citizen.preferred_language,
        email_verified: citizen.email_verified,
        reward_points: citizen.reward_points,
        actorType: 'citizen',
      },
    });
  });

  router.post('/auth/google', authRateLimiter, async (req: Request, res: Response) => {
    const idToken = String(req.body?.idToken || '');
    const actorType = String(req.body?.actorType || '');
    const portal = req.body?.portal;

    if (!idToken || (actorType !== 'citizen' && actorType !== 'staff')) {
      res.status(400).json({ error: 'A Firebase ID token and valid account type are required.' });
      return;
    }
    if (actorType === 'staff' && portal !== 'admin' && portal !== 'staff') {
      res.status(400).json({ error: 'Choose a valid staff portal.' });
      return;
    }

    let firebaseAuth;
    try {
      firebaseAuth = getFirebaseAdminAuth();
    } catch (error) {
      console.error('Firebase Admin configuration error:', error);
      res.status(503).json({ error: 'Google sign-in is not configured on the server.' });
      return;
    }

    let decodedToken;
    try {
      decodedToken = await firebaseAuth.verifyIdToken(idToken);
    } catch (error) {
      const code =
        typeof error === 'object' && error !== null && 'code' in error
          ? String(error.code)
          : '';
      if (['auth/argument-error', 'auth/id-token-expired', 'auth/invalid-id-token'].includes(code)) {
        res.status(401).json({ error: 'Google sign-in could not be verified. Please try again.' });
        return;
      }
      console.error('Firebase ID token verification error:', error);
      res.status(503).json({ error: 'Google sign-in is temporarily unavailable.' });
      return;
    }

    const email = decodedToken.email?.trim().toLowerCase();
    if (
      !email ||
      decodedToken.email_verified !== true ||
      decodedToken.firebase?.sign_in_provider !== 'google.com'
    ) {
      res.status(401).json({ error: 'Use a verified Google account to sign in.' });
      return;
    }

    if (actorType === 'citizen') {
      const citizen = db
        .prepare(
          `SELECT id, first_name, last_name, age, mobile, email, preferred_language, email_verified, reward_points
           FROM citizens WHERE LOWER(email) = ? AND email_verified = 1 AND is_active = 1`
        )
        .get(email) as Record<string, unknown> | undefined;

      if (!citizen) {
        res.status(403).json({
          error: 'No verified citizen account matches this Google account. Register first, then try again.',
        });
        return;
      }

      const session = createSessionToken({
        sub: Number(citizen.id),
        actorType: 'citizen',
        email: String(citizen.email),
      });
      setSessionCookie(req, res, session);
      logAudit(db, 'citizen', Number(citizen.id), 'google_login', 'citizen', Number(citizen.id));
      res.json({ user: { ...citizen, actorType: 'citizen' } });
      return;
    }

    const staff = db
      .prepare(
        `SELECT su.id, su.full_name, su.email, su.role, su.department_id, su.is_active,
                d.name_en as department_name
         FROM staff_users su
         LEFT JOIN departments d ON d.id = su.department_id
         WHERE LOWER(su.email) = ?`
      )
      .get(email) as Record<string, unknown> | undefined;

    if (!staff || staff.is_active !== 1) {
      res.status(403).json({ error: 'No active municipal staff account matches this Google account.' });
      return;
    }
    if (portal === 'admin' && staff.role !== 'super_admin') {
      res.status(403).json({ error: 'Use the staff portal for this account.' });
      return;
    }
    if (portal === 'staff' && staff.role === 'super_admin') {
      res.status(403).json({ error: 'Super Admin accounts must use the admin portal.' });
      return;
    }

    const session = createSessionToken({
      sub: Number(staff.id),
      actorType: 'staff',
      role: staff.role as StaffRole,
      email: String(staff.email),
    });
    setSessionCookie(req, res, session);
    logAudit(db, 'staff', Number(staff.id), 'google_login', 'staff_user', Number(staff.id));
    res.json({ user: { ...staff, actorType: 'staff' } });
  });

  router.post('/auth/forgot-password', otpRateLimiter, async (req: Request, res: Response) => {
    const cleanEmail = String(req.body?.email || '').trim().toLowerCase();
    if (!validateEmailFormat(cleanEmail)) {
      res.status(400).json({ error: 'Enter a valid email address.' });
      return;
    }

    const citizen = db
      .prepare('SELECT id, first_name, mobile FROM citizens WHERE email = ?')
      .get(cleanEmail) as { id: number; first_name: string; mobile: string } | undefined;

    if (citizen) {
      const otp = generateSixDigitOtp();
      const otpHashed = hashOtp(cleanEmail, otp);
      const expiresAt = new Date(Date.now() + 10 * 60_000).toISOString();
      db.prepare(
        "UPDATE otp_verifications SET consumed = 1 WHERE email = ? AND channel = 'password_reset'"
      ).run(cleanEmail);
      db.prepare(
        `INSERT INTO otp_verifications (email, channel, otp_hash, attempts, max_attempts, expires_at, last_sent_at, consumed)
         VALUES (?, 'password_reset', ?, 0, 5, ?, ?, 0)`
      ).run(cleanEmail, otpHashed, expiresAt, new Date().toISOString());

      await dispatchNotification(db, io, {
        citizenId: citizen.id,
        toEmail: cleanEmail,
        toMobile: citizen.mobile,
        preferredChannel: 'email',
        notificationType: 'password_reset',
        subject: 'CivicQueue Password Reset Code',
        body: `Hello ${citizen.first_name},\n\nUse this 6-digit reset code to set a new password: ${otp}\n\nValid for 10 minutes.`,
        devOtpCode: otp,
      });
    }

    res.json({
      message: 'If an account matches that email, a password reset OTP has been sent.',
    });
  });

  router.post('/auth/reset-password', otpRateLimiter, async (req: Request, res: Response) => {
    const cleanEmail = String(req.body?.email || '').trim().toLowerCase();
    const otp = String(req.body?.otp || '').trim();
    const newPassword = String(req.body?.newPassword || '');

    if (!cleanEmail || !/^\d{6}$/.test(otp)) {
      res.status(400).json({ error: 'Valid email and 6-digit reset OTP are required.' });
      return;
    }
    const passErr = validatePasswordStrength(newPassword);
    if (passErr) {
      res.status(400).json({ error: passErr });
      return;
    }

    const record = db
      .prepare(
        `SELECT * FROM otp_verifications
         WHERE email = ? AND channel = 'password_reset' AND consumed = 0
         ORDER BY id DESC LIMIT 1`
      )
      .get(cleanEmail) as Record<string, unknown> | undefined;

    if (!record || Date.parse(String(record.expires_at)) < Date.now()) {
      res.status(400).json({ error: 'Reset code is invalid or expired.' });
      return;
    }
    if (Number(record.attempts) >= Number(record.max_attempts)) {
      res.status(429).json({ error: 'Too many failed reset attempts. Request a new code.' });
      return;
    }

    const providedHash = hashOtp(cleanEmail, otp);
    const expectedHash = String(record.otp_hash);
    if (
      providedHash.length !== expectedHash.length ||
      !crypto.timingSafeEqual(Buffer.from(providedHash), Buffer.from(expectedHash))
    ) {
      db.prepare('UPDATE otp_verifications SET attempts = attempts + 1 WHERE id = ?').run(
        Number(record.id)
      );
      res.status(400).json({ error: 'Incorrect reset OTP code.' });
      return;
    }

    const hash = await hashPassword(newPassword);
    db.prepare('UPDATE otp_verifications SET consumed = 1 WHERE id = ?').run(Number(record.id));
    db.prepare(
      "UPDATE citizens SET password_hash = ?, email_verified = 1, is_active = 1, updated_at = datetime('now') WHERE email = ?"
    ).run(hash, cleanEmail);

    res.json({ message: 'Password updated successfully. You may now log in.' });
  });

  router.post('/auth/logout', (req: Request, res: Response) => {
    clearSessionCookie(req, res);
    res.json({ message: 'Logged out.' });
  });

  router.get('/auth/me', (req: Request, res: Response) => {
    const token = extractAuthToken(req);
    if (!token) {
      res.json({ user: null });
      return;
    }
    const payload = verifySessionToken(token);
    if (!payload) {
      res.json({ user: null });
      return;
    }

    if (payload.actorType === 'citizen') {
      const citizen = db
        .prepare(
          'SELECT id, first_name, last_name, age, mobile, email, preferred_language, email_verified, reward_points FROM citizens WHERE id = ?'
        )
        .get(payload.sub) as Record<string, unknown> | undefined;
      res.json({ user: citizen ? { ...citizen, actorType: 'citizen' } : null });
      return;
    }

    const staff = db
      .prepare(
        `SELECT su.id, su.full_name, su.email, su.role, su.department_id, su.is_active,
                d.name_en as department_name
         FROM staff_users su
         LEFT JOIN departments d ON d.id = su.department_id
         WHERE su.id = ? AND su.is_active = 1`
      )
      .get(payload.sub) as Record<string, unknown> | undefined;

    res.json({ user: staff ? { ...staff, actorType: 'staff' } : null });
  });

  // ------------------------------------------------------------------
  // Admin Auth, First-Run Super Admin Bootstrap & Staff RBAC
  // ------------------------------------------------------------------
  function safeSecretEqual(provided: string, expected: string): boolean {
    const a = crypto.createHash('sha256').update(provided).digest();
    const b = crypto.createHash('sha256').update(expected).digest();
    return crypto.timingSafeEqual(a, b);
  }

  router.get('/admin/bootstrap-status', (_req: Request, res: Response) => {
    const row = db
      .prepare("SELECT COUNT(*) as count FROM staff_users WHERE role = 'super_admin'")
      .get() as { count: number };
    res.json({
      initialized: row.count > 0,
      requiresPasscode: Boolean(process.env.ADMIN_BOOTSTRAP_PASSCODE),
    });
  });

  router.post('/admin/bootstrap', authRateLimiter, async (req: Request, res: Response) => {
    const existingCount = (
      db
        .prepare("SELECT COUNT(*) as count FROM staff_users WHERE role = 'super_admin'")
        .get() as { count: number }
    ).count;

    if (existingCount > 0) {
      res.status(409).json({ error: 'Super Admin account is already initialized.' });
      return;
    }

    const expectedPasscode = process.env.ADMIN_BOOTSTRAP_PASSCODE;
    if (process.env.NODE_ENV === 'production' && !expectedPasscode) {
      res.status(503).json({ error: 'Admin bootstrap is not configured for production.' });
      return;
    }
    if (expectedPasscode && !safeSecretEqual(String(req.body?.passcode || ''), expectedPasscode)) {
      res.status(403).json({ error: 'Invalid bootstrap passcode.' });
      return;
    }

    const fullName = String(req.body?.fullName || '').trim();
    const email = String(req.body?.email || '').trim().toLowerCase();
    const password = String(req.body?.password || '');

    if (!fullName || !validateEmailFormat(email)) {
      res.status(400).json({ error: 'Full name and valid official email are required.' });
      return;
    }
    const passErr = validatePasswordStrength(password);
    if (passErr) {
      res.status(400).json({ error: passErr });
      return;
    }

    const hash = await hashPassword(password);
    const result = db
      .prepare(
        `INSERT INTO staff_users (full_name, email, password_hash, role, department_id, is_active)
         VALUES (?, ?, ?, 'super_admin', NULL, 1)`
      )
      .run(fullName, email, hash);
    const staffId = Number(result.lastInsertRowid);

    const session = createSessionToken({
      sub: staffId,
      actorType: 'staff',
      role: 'super_admin',
      email,
    });
    setSessionCookie(req, res, session);
    logAudit(db, 'staff', staffId, 'super_admin_bootstrap', 'staff_user', staffId, { email });

    res.status(201).json({
      user: {
        id: staffId,
        full_name: fullName,
        email,
        role: 'super_admin',
        department_id: null,
        actorType: 'staff',
      },
    });
  });

  router.post('/admin/register', authRateLimiter, (_req: Request, res: Response) => {
    res.status(410).json({
      error: 'Staff accounts are created by a Super Admin from the admin portal.',
    });
  });

  const authenticateStaffPortal = async (
    req: Request,
    res: Response,
    portal: 'admin' | 'staff'
  ) => {
    const email = String(req.body?.email || '').trim().toLowerCase();
    const password = String(req.body?.password || '');

    const staff = db
      .prepare(
        `SELECT su.*, d.name_en as department_name
         FROM staff_users su
         LEFT JOIN departments d ON d.id = su.department_id
         WHERE su.email = ?`
      )
      .get(email) as Record<string, unknown> | undefined;

    if (!staff || !(await verifyPassword(password, String(staff.password_hash)))) {
      res.status(401).json({ error: 'Invalid staff credentials.' });
      return;
    }
    if (staff.is_active !== 1) {
      res.status(403).json({
        error: 'This account has been deactivated. Contact a Super Admin.',
      });
      return;
    }
    if (portal === 'admin' && staff.role !== 'super_admin') {
      res.status(403).json({ error: 'Use the staff portal for this account.' });
      return;
    }
    if (portal === 'staff' && staff.role === 'super_admin') {
      res.status(403).json({ error: 'Super Admin accounts must use the admin portal.' });
      return;
    }

    const session = createSessionToken({
      sub: Number(staff.id),
      actorType: 'staff',
      role: staff.role as StaffRole,
      email: String(staff.email),
    });
    setSessionCookie(req, res, session);
    logAudit(db, 'staff', Number(staff.id), 'staff_login', 'staff_user', Number(staff.id));

    res.json({
      user: {
        id: staff.id,
        full_name: staff.full_name,
        email: staff.email,
        role: staff.role,
        department_id: staff.department_id,
        department_name: staff.department_name,
        actorType: 'staff',
      },
    });
  };

  router.post('/admin/login', authRateLimiter, (req: Request, res: Response) => {
    void authenticateStaffPortal(req, res, 'admin');
  });

  router.post('/staff/login', authRateLimiter, (req: Request, res: Response) => {
    void authenticateStaffPortal(req, res, 'staff');
  });

  router.get(
    '/admin/staff',
    requireAuth('staff'),
    requireStaffRole('super_admin', 'supervisor'),
    (_req: AuthenticatedRequest, res: Response) => {
      const staff = db
        .prepare(
          `SELECT su.id, su.full_name, su.email, su.role, su.department_id, su.is_active, su.created_at,
                  d.name_en as department_name
           FROM staff_users su
           LEFT JOIN departments d ON d.id = su.department_id
           ORDER BY su.id ASC`
        )
        .all();
      res.json({ staff });
    }
  );

  router.post(
    '/admin/staff',
    requireAuth('staff'),
    requireStaffRole('super_admin'),
    async (req: AuthenticatedRequest, res: Response) => {
      const fullName = String(req.body?.fullName || '').trim();
      const email = String(req.body?.email || '').trim().toLowerCase();
      const password = String(req.body?.password || '');
      const role = String(req.body?.role || '') as StaffRole;
      const departmentId = req.body?.departmentId ? Number(req.body.departmentId) : null;

      if (!fullName || !validateEmailFormat(email)) {
        res.status(400).json({ error: 'Full name and valid email are required.' });
        return;
      }
      if (!['super_admin', 'department_admin', 'counter_operator', 'supervisor'].includes(role)) {
        res.status(400).json({ error: 'Invalid staff role.' });
        return;
      }
      const passErr = validatePasswordStrength(password);
      if (passErr) {
        res.status(400).json({ error: passErr });
        return;
      }

      const existing = db.prepare('SELECT id FROM staff_users WHERE email = ?').get(email);
      if (existing) {
        res.status(409).json({ error: 'A staff account with this email already exists.' });
        return;
      }

      const hash = await hashPassword(password);
      const result = db
        .prepare(
          'INSERT INTO staff_users (full_name, email, password_hash, role, department_id, is_active) VALUES (?, ?, ?, ?, ?, 1)'
        )
        .run(fullName, email, hash, role, departmentId);
      const id = Number(result.lastInsertRowid);
      logAudit(db, 'staff', req.auth!.sub, 'create_staff_user', 'staff_user', id, { role, email });

      res.status(201).json({ id, full_name: fullName, email, role, department_id: departmentId });
    }
  );

  router.put(
    '/admin/staff/:id',
    requireAuth('staff'),
    requireStaffRole('super_admin'),
    (req: AuthenticatedRequest, res: Response) => {
      const id = Number(req.params.id);
      const isActive = req.body?.isActive !== undefined ? (req.body.isActive ? 1 : 0) : undefined;
      const role = req.body?.role ? String(req.body.role) : undefined;
      const departmentId =
        req.body?.departmentId !== undefined
          ? req.body.departmentId === null
            ? null
            : Number(req.body.departmentId)
          : undefined;

      const current = db.prepare('SELECT * FROM staff_users WHERE id = ?').get(id) as
        | Record<string, unknown>
        | undefined;
      if (!current) {
        res.status(404).json({ error: 'Staff account not found.' });
        return;
      }

      if (id === req.auth!.sub && isActive === 0) {
        res.status(400).json({ error: 'You cannot remove your own admin access.' });
        return;
      }

      const removingSuperAdmin =
        current.role === 'super_admin' &&
        (isActive === 0 || (role !== undefined && role !== 'super_admin'));
      if (removingSuperAdmin && Number(current.is_active) === 1) {
        const activeSuperAdmins = db
          .prepare("SELECT COUNT(*) as count FROM staff_users WHERE role = 'super_admin' AND is_active = 1")
          .get() as { count: number };
        if (activeSuperAdmins.count <= 1) {
          res.status(409).json({ error: 'At least one active Super Admin must remain.' });
          return;
        }
      }

      db.prepare(
        `UPDATE staff_users
         SET is_active = ?, role = ?, department_id = ?, updated_at = datetime('now')
         WHERE id = ?`
      ).run(
        isActive ?? Number(current.is_active),
        role ?? String(current.role),
        departmentId !== undefined
          ? departmentId
          : current.department_id === null
            ? null
            : Number(current.department_id),
        id
      );
      logAudit(db, 'staff', req.auth!.sub, 'update_staff_user', 'staff_user', id, {
        isActive,
        role,
        departmentId,
      });
      res.json({ ok: true });
    }
  );

  // ------------------------------------------------------------------
  // Public Municipal Catalog & Slot Availability
  // ------------------------------------------------------------------
  router.get('/departments', (_req: Request, res: Response) => {
    const departments = db
      .prepare('SELECT * FROM departments WHERE is_active = 1 ORDER BY id ASC')
      .all();
    res.json({ departments });
  });

  router.get('/services', (_req: Request, res: Response) => {
    const services = db
      .prepare(
        `SELECT s.*, d.code as dept_code, d.name_en as dept_name_en, d.name_hi as dept_name_hi, d.name_kn as dept_name_kn
         FROM services s
         JOIN departments d ON d.id = s.department_id
         WHERE s.is_active = 1 AND d.is_active = 1
         ORDER BY s.id ASC`
      )
      .all() as Array<Record<string, unknown>>;

    const docs = db
      .prepare('SELECT * FROM service_documents ORDER BY service_id ASC, sort_order ASC')
      .all() as Array<Record<string, unknown>>;

    const docsByService: Record<number, Array<Record<string, unknown>>> = {};
    for (const doc of docs) {
      const sid = Number(doc.service_id);
      if (!docsByService[sid]) docsByService[sid] = [];
      docsByService[sid].push(doc);
    }

    res.json({
      services: services.map((s) => ({
        ...s,
        documents: docsByService[Number(s.id)] || [],
      })),
    });
  });

  router.get('/services/:id/documents', (req: Request, res: Response) => {
    const serviceId = Number(req.params.id);
    const documents = db
      .prepare('SELECT * FROM service_documents WHERE service_id = ? ORDER BY sort_order ASC')
      .all(serviceId);
    res.json({ documents });
  });

  router.get('/slots', (req: Request, res: Response) => {
    const serviceId = Number(req.query.serviceId || 1);
    const dateStr = String(req.query.date || new Date().toISOString().slice(0, 10));

    if (!/^\d{4}-\d{2}-\d{2}$/.test(dateStr)) {
      res.status(400).json({ error: 'Invalid date format (expected YYYY-MM-DD).' });
      return;
    }

    const specific = db
      .prepare('SELECT * FROM office_schedules WHERE schedule_date = ?')
      .get(dateStr) as Record<string, unknown> | undefined;

    const dow = new Date(`${dateStr}T12:00:00Z`).getUTCDay();
    const sched =
      specific ||
      (db
        .prepare('SELECT * FROM office_schedules WHERE schedule_date IS NULL AND day_of_week = ?')
        .get(dow) as Record<string, unknown> | undefined);

    if (!sched || sched.is_holiday === 1) {
      res.json({
        date: dateStr,
        isHoliday: true,
        reason: sched?.holiday_reason || 'Office closed (Sunday / Municipal Holiday)',
        slots: [],
      });
      return;
    }

    const rawSlots = computeSlotsForDate(
      String(sched.open_time),
      String(sched.close_time),
      Number(sched.slot_interval_min || 30)
    );
    const maxPerSlot = Number(sched.max_tokens_per_slot || 12);

    const counts = db
      .prepare(
        `SELECT slot_label, COUNT(*) as booked_count
         FROM tokens
         WHERE service_id = ? AND appointment_date = ? AND status != 'cancelled'
         GROUP BY slot_label`
      )
      .all(serviceId, dateStr) as Array<{ slot_label: string; booked_count: number }>;

    const countMap: Record<string, number> = {};
    for (const c of counts) countMap[c.slot_label] = c.booked_count;

    res.json({
      date: dateStr,
      isHoliday: false,
      slots: rawSlots.map((label) => {
        const used = countMap[label] || 0;
        return {
          label,
          booked: used,
          capacity: maxPerSlot,
          available: Math.max(0, maxPerSlot - used),
        };
      }),
    });
  });

  // ------------------------------------------------------------------
  // Citizen Profile, Dashboard & Language Persistence
  // ------------------------------------------------------------------
  router.get('/citizens/profile', requireAuth('citizen'), (req: AuthenticatedRequest, res: Response) => {
    const citizen = db
      .prepare(
        'SELECT id, first_name, last_name, age, mobile, email, preferred_language, email_verified, reward_points, created_at FROM citizens WHERE id = ?'
      )
      .get(req.auth!.sub);
    res.json({ profile: citizen });
  });

  router.put('/citizens/profile', requireAuth('citizen'), (req: AuthenticatedRequest, res: Response) => {
    const current = db
      .prepare('SELECT * FROM citizens WHERE id = ?')
      .get(req.auth!.sub) as Record<string, unknown>;

    const firstName = req.body?.firstName ? String(req.body.firstName).trim() : String(current.first_name);
    const lastName = req.body?.lastName ? String(req.body.lastName).trim() : String(current.last_name);
    const age = req.body?.age !== undefined ? Number(req.body.age) : Number(current.age);
    const preferredLanguage = ['en', 'hi', 'kn'].includes(String(req.body?.preferredLanguage))
      ? String(req.body.preferredLanguage)
      : String(current.preferred_language);

    let mobile = String(current.mobile);
    if (req.body?.mobile !== undefined) {
      if (!validateIndianMobile(String(req.body.mobile))) {
        res.status(400).json({ error: 'Enter a valid 10-digit Indian mobile number.' });
        return;
      }
      mobile = normalizeIndianMobile(String(req.body.mobile));
    }

    if (!Number.isInteger(age) || age < 16 || age > 120) {
      res.status(400).json({ error: 'Age must be between 16 and 120.' });
      return;
    }

    db.prepare(
      `UPDATE citizens
       SET first_name = ?, last_name = ?, age = ?, mobile = ?, preferred_language = ?, updated_at = datetime('now')
       WHERE id = ?`
    ).run(firstName, lastName, age, mobile, preferredLanguage, req.auth!.sub);

    const updated = db
      .prepare(
        'SELECT id, first_name, last_name, age, mobile, email, preferred_language, email_verified, reward_points FROM citizens WHERE id = ?'
      )
      .get(req.auth!.sub) as Record<string, unknown>;

    res.json({ profile: { ...updated, actorType: 'citizen' } });
  });

  router.get('/citizens/dashboard', requireAuth('citizen'), (req: AuthenticatedRequest, res: Response) => {
    const cid = req.auth!.sub;
    const profile = db
      .prepare(
        'SELECT id, first_name, last_name, age, mobile, email, preferred_language, email_verified, reward_points FROM citizens WHERE id = ?'
      )
      .get(cid);

    const tokens = db
      .prepare(
        `SELECT t.*, d.code as dept_code, d.name_en as dept_name_en, d.name_hi as dept_name_hi, d.name_kn as dept_name_kn,
                s.name_en as service_name_en, s.name_hi as service_name_hi, s.name_kn as service_name_kn,
                ct.counter_number, ct.label as counter_label
         FROM tokens t
         JOIN departments d ON d.id = t.department_id
         JOIN services s ON s.id = t.service_id
         LEFT JOIN counters ct ON ct.id = t.counter_id
         WHERE t.citizen_id = ?
         ORDER BY t.id DESC`
      )
      .all(cid) as Array<Record<string, unknown>>;

    const enrichedTokens = tokens.map((tok) => {
      let aheadCount = 0;
      if (['booked', 'waiting', 'priority_verified'].includes(String(tok.status))) {
        const aheadRow = db
          .prepare(
            `SELECT COUNT(*) as c FROM tokens
             WHERE department_id = ? AND appointment_date = ?
               AND status IN ('waiting', 'priority_verified', 'booked')
               AND daily_sequence < ?`
          )
          .get(
            Number(tok.department_id),
            String(tok.appointment_date),
            Number(tok.daily_sequence)
          ) as { c: number };
        aheadCount = aheadRow.c;
      }
      return { ...tok, ahead_count: aheadCount };
    });

    const preferences = db
      .prepare('SELECT * FROM notification_preferences WHERE citizen_id = ?')
      .get(cid);

    const notifications = db
      .prepare('SELECT * FROM notifications WHERE citizen_id = ? ORDER BY id DESC LIMIT 20')
      .all(cid);

    const rewardHistory = db
      .prepare('SELECT * FROM reward_transactions WHERE citizen_id = ? ORDER BY id DESC LIMIT 25')
      .all(cid);

    res.json({
      date: new Date().toISOString().slice(0, 10),
      profile,
      tokens: enrichedTokens,
      preferences,
      notifications,
      rewardHistory,
      directionsUrl: buildDavangereDirectionsUrl(),
    });
  });

  // ------------------------------------------------------------------
  // Token Booking, Cancellation & Priority Verification
  // ------------------------------------------------------------------
  router.post('/tokens', requireAuth('citizen'), async (req: AuthenticatedRequest, res: Response) => {
    const citizenId = req.auth!.sub;
    const serviceId = Number(req.body?.serviceId);
    const appointmentDate = String(req.body?.appointmentDate || new Date().toISOString().slice(0, 10));
    const slotLabel = String(req.body?.slotLabel || '').trim();
    const documentsAcknowledged = Boolean(req.body?.documentsAcknowledged);
    const requestedPriority = String(req.body?.priorityCategory || 'general') as PriorityCategory;
    const priorityReason = req.body?.priorityReason ? String(req.body.priorityReason).trim() : null;

    if (!documentsAcknowledged) {
      res.status(400).json({ error: 'Please confirm that you have reviewed the required documents checklist.' });
      return;
    }
    if (!['general', 'senior_citizen', 'differently_abled', 'emergency'].includes(requestedPriority)) {
      res.status(400).json({ error: 'Invalid priority category.' });
      return;
    }
    if (!/^\d{4}-\d{2}-\d{2}$/.test(appointmentDate) || !slotLabel) {
      res.status(400).json({ error: 'Valid appointment date and time slot are required.' });
      return;
    }

    const citizen = db
      .prepare('SELECT id, first_name, age, email, mobile FROM citizens WHERE id = ?')
      .get(citizenId) as { id: number; first_name: string; age: number; email: string; mobile: string } | undefined;

    const service = db
      .prepare(
        `SELECT s.*, d.code as dept_code, d.name_en as dept_name_en
         FROM services s
         JOIN departments d ON d.id = s.department_id
         WHERE s.id = ? AND s.is_active = 1`
      )
      .get(serviceId) as Record<string, unknown> | undefined;

    if (!citizen || !service) {
      res.status(404).json({ error: 'Citizen or municipal service not found.' });
      return;
    }

    const dow = new Date(`${appointmentDate}T12:00:00Z`).getUTCDay();
    const specificSched = db
      .prepare('SELECT * FROM office_schedules WHERE schedule_date = ?')
      .get(appointmentDate) as Record<string, unknown> | undefined;
    const sched =
      specificSched ||
      (db
        .prepare('SELECT * FROM office_schedules WHERE schedule_date IS NULL AND day_of_week = ?')
        .get(dow) as Record<string, unknown> | undefined);

    if (!sched || sched.is_holiday === 1) {
      res.status(400).json({ error: 'Selected date is a municipal holiday or office closed day.' });
      return;
    }

    const duplicate = db
      .prepare(
        `SELECT id, token_number FROM tokens
         WHERE citizen_id = ? AND service_id = ? AND appointment_date = ?
           AND status IN ('booked', 'waiting', 'priority_verified', 'called', 'serving')`
      )
      .get(citizenId, serviceId, appointmentDate) as { id: number; token_number: string } | undefined;

    if (duplicate) {
      res.status(409).json({
        error: `You already hold an active token (${duplicate.token_number}) for this service on ${appointmentDate}.`,
      });
      return;
    }

    const policy = getPriorityPolicy(db);
    let priorityVerified = 0;
    let needsStaffReview = false;
    if (requestedPriority === 'senior_citizen' && citizen.age >= policy.seniorMinAge) {
      priorityVerified = 1;
    } else if (requestedPriority !== 'general') {
      needsStaffReview = true;
    }

    const counterRows = db
      .prepare(
        `SELECT c.id, c.counter_number, c.label, c.status, c.supports_priority
         FROM counters c
         JOIN counter_assignments ca ON ca.counter_id = c.id
         WHERE ca.service_id = ?`
      )
      .all(serviceId) as Array<Record<string, unknown>>;

    const counterLoads = counterRows.map((c) => {
      const counts = db
        .prepare(
          `SELECT
             SUM(CASE WHEN status IN ('booked', 'waiting', 'priority_verified') THEN 1 ELSE 0 END) as waiting_count,
             SUM(CASE WHEN status IN ('called', 'serving') THEN 1 ELSE 0 END) as serving_count,
             SUM(CASE WHEN status IN ('waiting', 'priority_verified') AND priority_verified = 1 THEN 1 ELSE 0 END) as pri_waiting
           FROM tokens
           WHERE counter_id = ? AND appointment_date = ?`
        )
        .get(Number(c.id), appointmentDate) as {
        waiting_count: number | null;
        serving_count: number | null;
        pri_waiting: number | null;
      };
      return {
        id: Number(c.id),
        counterNumber: String(c.counter_number),
        label: String(c.label),
        status: String(c.status) as 'active' | 'paused' | 'inactive',
        supportsPriority: c.supports_priority === 1,
        waitingCount: counts.waiting_count || 0,
        servingCount: counts.serving_count || 0,
        estimatedServiceDurationMin: Number(service.estimated_duration_min || 15),
        priorityWaitingCount: counts.pri_waiting || 0,
      };
    });

    const assigned = selectLeastBusyCounter(counterLoads, requestedPriority !== 'general');
    if (!assigned) {
      res.status(409).json({
        error: 'No active service counters are currently available for this service.',
      });
      return;
    }

    let createdTokenId = 0;
    let tokenNumber = '';

    db.exec('BEGIN IMMEDIATE;');
    try {
      const seqRow = db
        .prepare(
          'SELECT COALESCE(MAX(daily_sequence), 0) as max_seq FROM tokens WHERE department_id = ? AND appointment_date = ?'
        )
        .get(Number(service.department_id), appointmentDate) as { max_seq: number };

      const nextSeq = seqRow.max_seq + 1;
      tokenNumber = formatTokenNumber(String(service.dept_code), nextSeq);

      const apptRes = db
        .prepare(
          "INSERT INTO appointments (citizen_id, service_id, appointment_date, slot_label, status) VALUES (?, ?, ?, ?, 'confirmed')"
        )
        .run(citizenId, serviceId, appointmentDate, slotLabel);
      const appointmentId = Number(apptRes.lastInsertRowid);

      const initialStatus = priorityVerified === 1 ? 'priority_verified' : 'waiting';
      const tokRes = db
        .prepare(
          `INSERT INTO tokens
            (token_number, citizen_id, department_id, service_id, counter_id, appointment_id, appointment_date, slot_label, daily_sequence, status, priority_category, priority_verified, documents_acknowledged, estimated_wait_min)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1, ?)`
        )
        .run(
          tokenNumber,
          citizenId,
          Number(service.department_id),
          serviceId,
          assigned.counterId,
          appointmentId,
          appointmentDate,
          slotLabel,
          nextSeq,
          initialStatus,
          requestedPriority,
          priorityVerified,
          assigned.estimatedWaitMin
        );

      createdTokenId = Number(tokRes.lastInsertRowid);

      db.prepare(
        "INSERT INTO queue_events (token_id, event_type, to_counter_id, notes) VALUES (?, 'token_booked', ?, ?)"
      ).run(
        createdTokenId,
        assigned.counterId,
        `Auto-assigned to least-busy Counter ${assigned.counterNumber} (workload score ${assigned.workloadScoreMin}m)`
      );

      if (needsStaffReview) {
        db.prepare(
          "INSERT INTO priority_requests (token_id, citizen_id, category, reason, status) VALUES (?, ?, ?, ?, 'pending')"
        ).run(createdTokenId, citizenId, requestedPriority, priorityReason);
      }

      db.exec('COMMIT;');
    } catch (err) {
      db.exec('ROLLBACK;');
      throw err;
    }

    const pref = db
      .prepare('SELECT channel FROM notification_preferences WHERE citizen_id = ?')
      .get(citizenId) as { channel: 'email' | 'sms' | 'both' } | undefined;

    await dispatchNotification(db, io, {
      citizenId,
      tokenId: createdTokenId,
      toEmail: citizen.email,
      toMobile: citizen.mobile,
      preferredChannel: pref?.channel || 'email',
      notificationType: 'token_confirmation',
      subject: `CivicQueue Token Confirmed: ${tokenNumber}`,
      body: `Hello ${citizen.first_name},\n\nYour CivicQueue token ${tokenNumber} is confirmed.\nDepartment: ${service.dept_name_en}\nService: ${service.name_en}\nDate & Slot: ${appointmentDate} (${slotLabel})\nAssigned Counter: Counter ${assigned.counterNumber} (${assigned.label})\nEstimated Wait: ~${assigned.estimatedWaitMin} mins\nLocation: Davanagere City Corporation, Old PB Road, Davangere 577002\nDirections: ${buildDavangereDirectionsUrl()}`,
      dedupeKey: `book:${createdTokenId}`,
    });

    emitQueueUpdate();

    const fullToken = db
      .prepare(
        `SELECT t.*, d.code as dept_code, d.name_en as dept_name_en, s.name_en as service_name_en,
                ct.counter_number, ct.label as counter_label
         FROM tokens t
         JOIN departments d ON d.id = t.department_id
         JOIN services s ON s.id = t.service_id
         LEFT JOIN counters ct ON ct.id = t.counter_id
         WHERE t.id = ?`
      )
      .get(createdTokenId);

    res.status(201).json({
      message: 'Token booked and assigned to the least busy counter.',
      token: fullToken,
      priorityReviewPending: needsStaffReview,
    });
  });

  router.get('/tokens/my', requireAuth('citizen'), (req: AuthenticatedRequest, res: Response) => {
    const tokens = db
      .prepare(
        `SELECT t.*, d.code as dept_code, d.name_en as dept_name_en, s.name_en as service_name_en,
                ct.counter_number, ct.label as counter_label
         FROM tokens t
         JOIN departments d ON d.id = t.department_id
         JOIN services s ON s.id = t.service_id
         LEFT JOIN counters ct ON ct.id = t.counter_id
         WHERE t.citizen_id = ?
         ORDER BY t.id DESC`
      )
      .all(req.auth!.sub);
    res.json({ tokens });
  });

  router.post(
    '/tokens/:id/cancel',
    requireAuth('citizen'),
    async (req: AuthenticatedRequest, res: Response) => {
      const tokenId = Number(req.params.id);
      const token = db
        .prepare('SELECT * FROM tokens WHERE id = ? AND citizen_id = ?')
        .get(tokenId, req.auth!.sub) as Record<string, unknown> | undefined;

      if (!token) {
        res.status(404).json({ error: 'Token not found.' });
        return;
      }
      if (['serving', 'completed', 'cancelled'].includes(String(token.status))) {
        res.status(400).json({ error: `Cannot cancel token in '${token.status}' state.` });
        return;
      }

      db.prepare("UPDATE tokens SET status = 'cancelled', updated_at = datetime('now') WHERE id = ?").run(
        tokenId
      );
      if (token.appointment_id) {
        db.prepare("UPDATE appointments SET status = 'cancelled' WHERE id = ?").run(
          Number(token.appointment_id)
        );
      }
      db.prepare(
        "INSERT INTO queue_events (token_id, event_type, notes) VALUES (?, 'token_cancelled', 'Cancelled by citizen')"
      ).run(tokenId);

      const citizen = db
        .prepare('SELECT first_name, email, mobile FROM citizens WHERE id = ?')
        .get(req.auth!.sub) as { first_name: string; email: string; mobile: string };

      await dispatchNotification(db, io, {
        citizenId: req.auth!.sub,
        tokenId,
        toEmail: citizen.email,
        toMobile: citizen.mobile,
        preferredChannel: 'email',
        notificationType: 'token_cancelled',
        subject: `CivicQueue Token Cancelled: ${token.token_number}`,
        body: `Hello ${citizen.first_name}, your token ${token.token_number} for ${token.appointment_date} has been cancelled as requested.`,
      });

      emitQueueUpdate();
      res.json({ message: 'Token cancelled.' });
    }
  );

  router.post(
    '/priority/request',
    requireAuth('citizen'),
    (req: AuthenticatedRequest, res: Response) => {
      const tokenId = Number(req.body?.tokenId);
      const category = String(req.body?.category || '') as PriorityCategory;
      const reason = String(req.body?.reason || '').trim();

      if (!['senior_citizen', 'differently_abled', 'emergency'].includes(category)) {
        res.status(400).json({ error: 'Invalid priority category.' });
        return;
      }

      const token = db
        .prepare('SELECT * FROM tokens WHERE id = ? AND citizen_id = ?')
        .get(tokenId, req.auth!.sub) as Record<string, unknown> | undefined;
      if (!token) {
        res.status(404).json({ error: 'Token not found.' });
        return;
      }

      const existing = db
        .prepare("SELECT id FROM priority_requests WHERE token_id = ? AND status = 'pending'")
        .get(tokenId);
      if (existing) {
        res.status(409).json({ error: 'A priority verification request is already pending for this token.' });
        return;
      }

      const resInsert = db
        .prepare(
          "INSERT INTO priority_requests (token_id, citizen_id, category, reason, status) VALUES (?, ?, ?, ?, 'pending')"
        )
        .run(tokenId, req.auth!.sub, category, reason || null);

      db.prepare('UPDATE tokens SET priority_category = ? WHERE id = ?').run(category, tokenId);
      emitQueueUpdate();

      res.status(201).json({
        id: Number(resInsert.lastInsertRowid),
        message: 'Priority verification request submitted for municipal staff review.',
      });
    }
  );

  router.post(
    '/priority/:id/verify',
    requireAuth('staff'),
    requireStaffRole('super_admin', 'department_admin', 'counter_operator', 'supervisor'),
    (req: AuthenticatedRequest, res: Response) => {
      const requestId = Number(req.params.id);
      const decision = String(req.body?.decision || '').toLowerCase();
      const reviewNotes = req.body?.reviewNotes ? String(req.body.reviewNotes).trim() : null;

      if (!['approve', 'reject'].includes(decision)) {
        res.status(400).json({ error: 'Decision must be approve or reject.' });
        return;
      }

      const pr = db.prepare('SELECT * FROM priority_requests WHERE id = ?').get(requestId) as
        | Record<string, unknown>
        | undefined;
      if (!pr) {
        res.status(404).json({ error: 'Priority request not found.' });
        return;
      }

      const newStatus = decision === 'approve' ? 'approved' : 'rejected';
      db.prepare(
        `UPDATE priority_requests
         SET status = ?, reviewed_by_staff_id = ?, review_notes = ?, reviewed_at = datetime('now')
         WHERE id = ?`
      ).run(newStatus, req.auth!.sub, reviewNotes, requestId);

      if (decision === 'approve') {
        db.prepare(
          `UPDATE tokens
           SET priority_verified = 1,
               priority_category = ?,
               status = CASE WHEN status IN ('booked', 'waiting') THEN 'priority_verified' ELSE status END,
               updated_at = datetime('now')
           WHERE id = ?`
        ).run(String(pr.category), Number(pr.token_id));
      } else {
        db.prepare(
          "UPDATE tokens SET priority_verified = 0, priority_category = 'general', updated_at = datetime('now') WHERE id = ?"
        ).run(Number(pr.token_id));
      }

      db.prepare(
        'INSERT INTO queue_events (token_id, event_type, actor_staff_id, notes) VALUES (?, ?, ?, ?)'
      ).run(
        Number(pr.token_id),
        `priority_${newStatus}`,
        req.auth!.sub,
        reviewNotes || `Priority ${newStatus}`
      );

      logAudit(db, 'staff', req.auth!.sub, `priority_${newStatus}`, 'priority_request', requestId, {
        tokenId: pr.token_id,
        category: pr.category,
      });

      emitQueueUpdate();
      res.json({ ok: true, status: newStatus });
    }
  );

  // ------------------------------------------------------------------
  // Queue Operations & Live Status
  // ------------------------------------------------------------------
  router.get('/queue/status', (_req: Request, res: Response) => {
    res.json(buildPublicQueueSnapshot(db));
  });

  router.post(
    '/queue/next',
    requireAuth('staff'),
    requireStaffRole('super_admin', 'department_admin', 'counter_operator', 'supervisor'),
    async (req: AuthenticatedRequest, res: Response) => {
      const counterId = req.body?.counterId ? Number(req.body.counterId) : null;
      const departmentId = req.body?.departmentId ? Number(req.body.departmentId) : null;
      const today = new Date().toISOString().slice(0, 10);

      let targetCounter: Record<string, unknown> | undefined;
      if (counterId) {
        targetCounter = db.prepare('SELECT * FROM counters WHERE id = ?').get(counterId) as
          | Record<string, unknown>
          | undefined;
      } else if (departmentId) {
        targetCounter = db
          .prepare("SELECT * FROM counters WHERE department_id = ? AND status = 'active' ORDER BY id ASC LIMIT 1")
          .get(departmentId) as Record<string, unknown> | undefined;
      } else {
        targetCounter = db
          .prepare("SELECT * FROM counters WHERE status = 'active' ORDER BY id ASC LIMIT 1")
          .get() as Record<string, unknown> | undefined;
      }

      if (!targetCounter || targetCounter.status !== 'active') {
        res.status(400).json({ error: 'Selected counter is not active.' });
        return;
      }

      // Auto-complete any currently serving token at this counter first
      const currentlyServing = db
        .prepare(
          "SELECT id FROM tokens WHERE counter_id = ? AND appointment_date = ? AND status IN ('called', 'serving')"
        )
        .all(Number(targetCounter.id), today) as Array<{ id: number }>;

      for (const cur of currentlyServing) {
        db.prepare(
          "UPDATE tokens SET status = 'completed', completed_at = datetime('now'), updated_at = datetime('now') WHERE id = ?"
        ).run(cur.id);
        db.prepare(
          "INSERT INTO queue_events (token_id, event_type, from_counter_id, actor_staff_id, notes) VALUES (?, 'auto_completed_on_next', ?, ?, 'Completed prior to calling next token')"
        ).run(cur.id, Number(targetCounter.id), req.auth!.sub);
      }

      // Fetch waiting tokens assigned to this counter (or department fallback if counter queue empty)
      let waitingRows = db
        .prepare(
          `SELECT * FROM tokens
           WHERE counter_id = ? AND appointment_date = ? AND status IN ('waiting', 'priority_verified', 'booked')
           ORDER BY daily_sequence ASC`
        )
        .all(Number(targetCounter.id), today) as Array<Record<string, unknown>>;

      if (waitingRows.length === 0) {
        waitingRows = db
          .prepare(
            `SELECT * FROM tokens
             WHERE department_id = ? AND appointment_date = ? AND status IN ('waiting', 'priority_verified', 'booked')
             ORDER BY daily_sequence ASC`
          )
          .all(Number(targetCounter.department_id), today) as Array<Record<string, unknown>>;
      }

      const nowMs = Date.now();
      const candidates: QueueCandidateToken[] = waitingRows.map((r) => ({
        id: Number(r.id),
        tokenNumber: String(r.token_number),
        status: String(r.status) === 'booked' ? 'waiting' : (String(r.status) as QueueCandidateToken['status']),
        priorityCategory: String(r.priority_category) as PriorityCategory,
        priorityVerified: r.priority_verified === 1,
        dailySequence: Number(r.daily_sequence),
        waitingMinutes: Math.max(
          0,
          Math.floor((nowMs - Date.parse(String(r.created_at).replace(' ', 'T') + 'Z')) / 60000)
        ),
        createdAt: String(r.created_at),
      }));

      const consecutiveCount = Number(getSetting(db, 'consecutive_priority_count', '0'));
      const policy = getPriorityPolicy(db);
      const decision = selectNextQueueToken(candidates, consecutiveCount, policy);

      if (!decision.selectedToken) {
        emitQueueUpdate();
        res.json({
          message: 'No waiting tokens remaining for this counter/department.',
          calledToken: null,
          selectionReason: decision.selectionReason,
        });
        return;
      }

      const selectedId = decision.selectedToken.id;
      db.prepare(
        `UPDATE tokens
         SET status = 'serving',
             counter_id = ?,
             called_at = datetime('now'),
             serving_started_at = datetime('now'),
             updated_at = datetime('now')
         WHERE id = ?`
      ).run(Number(targetCounter.id), selectedId);

      setSetting(db, 'consecutive_priority_count', String(decision.nextConsecutivePriorityCalls));

      db.prepare(
        "INSERT INTO queue_events (token_id, event_type, to_counter_id, actor_staff_id, notes) VALUES (?, 'token_called', ?, ?, ?)"
      ).run(selectedId, Number(targetCounter.id), req.auth!.sub, decision.selectionReason);

      logAudit(db, 'staff', req.auth!.sub, 'call_next_token', 'token', selectedId, {
        tokenNumber: decision.selectedToken.tokenNumber,
        counterNumber: targetCounter.counter_number,
        reason: decision.selectionReason,
      });

      const oledPayload = broadcastTokenToIot(
        db,
        io,
        decision.selectedToken.tokenNumber,
        String(targetCounter.counter_number),
        Number(targetCounter.id)
      );

      // Notify citizen that their token is called
      const calledRow = db
        .prepare(
          `SELECT t.*, c.first_name, c.email, c.mobile, np.channel
           FROM tokens t
           JOIN citizens c ON c.id = t.citizen_id
           LEFT JOIN notification_preferences np ON np.citizen_id = c.id
           WHERE t.id = ?`
        )
        .get(selectedId) as Record<string, unknown>;

      await dispatchNotification(db, io, {
        citizenId: Number(calledRow.citizen_id),
        tokenId: selectedId,
        toEmail: String(calledRow.email),
        toMobile: String(calledRow.mobile),
        preferredChannel: (calledRow.channel as 'email' | 'sms' | 'both') || 'email',
        notificationType: 'token_called',
        subject: `Your Turn Now: Token ${calledRow.token_number} at Counter ${targetCounter.counter_number}`,
        body: `Hello ${calledRow.first_name}, your token ${calledRow.token_number} is now being called at Counter ${targetCounter.counter_number} (${targetCounter.label}). Please proceed immediately.`,
        dedupeKey: `called:${selectedId}:${Date.now()}`,
      });

      emitQueueUpdate();

      res.json({
        message: `Called token ${decision.selectedToken.tokenNumber} to Counter ${targetCounter.counter_number}.`,
        calledToken: calledRow,
        selectionReason: decision.selectionReason,
        oledPayload,
      });
    }
  );

  router.post(
    '/queue/:id/recall',
    requireAuth('staff'),
    requireStaffRole('super_admin', 'department_admin', 'counter_operator', 'supervisor'),
    (req: AuthenticatedRequest, res: Response) => {
      const tokenId = Number(req.params.id);
      const token = db
        .prepare(
          `SELECT t.*, ct.counter_number
           FROM tokens t
           LEFT JOIN counters ct ON ct.id = t.counter_id
           WHERE t.id = ?`
        )
        .get(tokenId) as Record<string, unknown> | undefined;

      if (!token) {
        res.status(404).json({ error: 'Token not found.' });
        return;
      }

      const payload = formatOledAndSpeechPayload(
        String(token.token_number),
        String(token.counter_number || '01')
      );
      io.emit('iot:token_called', { ...payload, recalled: true });

      db.prepare(
        "INSERT INTO queue_events (token_id, event_type, to_counter_id, actor_staff_id, notes) VALUES (?, 'token_recalled', ?, ?, 'Manual counter recall')"
      ).run(tokenId, token.counter_id ? Number(token.counter_id) : null, req.auth!.sub);

      res.json({ message: `Recalled ${token.token_number}.`, oledPayload: payload });
    }
  );

  router.post(
    '/queue/:id/complete',
    requireAuth('staff'),
    requireStaffRole('super_admin', 'department_admin', 'counter_operator', 'supervisor'),
    (req: AuthenticatedRequest, res: Response) => {
      const tokenId = Number(req.params.id);
      const token = db.prepare('SELECT * FROM tokens WHERE id = ?').get(tokenId) as
        | Record<string, unknown>
        | undefined;
      if (!token) {
        res.status(404).json({ error: 'Token not found.' });
        return;
      }

      db.prepare(
        "UPDATE tokens SET status = 'completed', completed_at = datetime('now'), updated_at = datetime('now') WHERE id = ?"
      ).run(tokenId);
      if (token.appointment_id) {
        db.prepare("UPDATE appointments SET status = 'completed' WHERE id = ?").run(
          Number(token.appointment_id)
        );
      }
      db.prepare(
        "INSERT INTO queue_events (token_id, event_type, from_counter_id, actor_staff_id, notes) VALUES (?, 'token_completed', ?, ?, 'Completed at counter')"
      ).run(tokenId, token.counter_id ? Number(token.counter_id) : null, req.auth!.sub);

      emitQueueUpdate();
      res.json({ message: `Token ${token.token_number} marked completed.` });
    }
  );

  router.post(
    '/queue/:id/skip',
    requireAuth('staff'),
    requireStaffRole('super_admin', 'department_admin', 'counter_operator', 'supervisor'),
    (req: AuthenticatedRequest, res: Response) => {
      const tokenId = Number(req.params.id);
      const reason = req.body?.reason ? String(req.body.reason) : 'Citizen did not arrive at counter';
      const token = db.prepare('SELECT * FROM tokens WHERE id = ?').get(tokenId) as
        | Record<string, unknown>
        | undefined;
      if (!token) {
        res.status(404).json({ error: 'Token not found.' });
        return;
      }

      db.prepare("UPDATE tokens SET status = 'skipped', updated_at = datetime('now') WHERE id = ?").run(
        tokenId
      );
      db.prepare(
        "INSERT INTO queue_events (token_id, event_type, from_counter_id, actor_staff_id, notes) VALUES (?, 'token_skipped', ?, ?, ?)"
      ).run(tokenId, token.counter_id ? Number(token.counter_id) : null, req.auth!.sub, reason);

      emitQueueUpdate();
      res.json({ message: `Token ${token.token_number} skipped.` });
    }
  );

  router.post(
    '/queue/:id/transfer',
    requireAuth('staff'),
    requireStaffRole('super_admin', 'department_admin', 'counter_operator', 'supervisor'),
    (req: AuthenticatedRequest, res: Response) => {
      const tokenId = Number(req.params.id);
      const toCounterId = Number(req.body?.counterId);

      const token = db.prepare('SELECT * FROM tokens WHERE id = ?').get(tokenId) as
        | Record<string, unknown>
        | undefined;
      const destCounter = db.prepare('SELECT * FROM counters WHERE id = ?').get(toCounterId) as
        | Record<string, unknown>
        | undefined;

      if (!token || !destCounter) {
        res.status(404).json({ error: 'Token or destination counter not found.' });
        return;
      }

      db.prepare(
        "UPDATE tokens SET counter_id = ?, department_id = ?, updated_at = datetime('now') WHERE id = ?"
      ).run(toCounterId, Number(destCounter.department_id), tokenId);

      db.prepare(
        "INSERT INTO queue_events (token_id, event_type, from_counter_id, to_counter_id, actor_staff_id, notes) VALUES (?, 'token_transferred', ?, ?, ?, ?)"
      ).run(
        tokenId,
        token.counter_id ? Number(token.counter_id) : null,
        toCounterId,
        req.auth!.sub,
        `Transferred to Counter ${destCounter.counter_number}`
      );

      logAudit(db, 'staff', req.auth!.sub, 'transfer_token', 'token', tokenId, {
        fromCounterId: token.counter_id,
        toCounterId,
      });

      emitQueueUpdate();
      res.json({ message: `Token transferred to Counter ${destCounter.counter_number}.` });
    }
  );

  // ------------------------------------------------------------------
  // Notification Preferences & Logs
  // ------------------------------------------------------------------
  router.get('/notifications', requireAuth('citizen'), (req: AuthenticatedRequest, res: Response) => {
    const notifications = db
      .prepare('SELECT * FROM notifications WHERE citizen_id = ? ORDER BY id DESC LIMIT 30')
      .all(req.auth!.sub);
    res.json({ notifications });
  });

  router.put(
    '/notification-preferences',
    requireAuth('citizen'),
    (req: AuthenticatedRequest, res: Response) => {
      const channel = ['email', 'sms', 'both'].includes(String(req.body?.channel))
        ? String(req.body.channel)
        : 'email';
      const remind24h = req.body?.remind24h ? 1 : 0;
      const remind12h = req.body?.remind12h ? 1 : 0;
      const remind6h = req.body?.remind6h ? 1 : 0;
      const remind3h = req.body?.remind3h ? 1 : 0;
      const remind1h = req.body?.remind1h ? 1 : 0;
      const optOutNonEssential = req.body?.optOutNonEssential ? 1 : 0;

      db.prepare(
        `INSERT INTO notification_preferences
          (citizen_id, channel, remind_24h, remind_12h, remind_6h, remind_3h, remind_1h, opt_out_non_essential, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, datetime('now'))
         ON CONFLICT(citizen_id) DO UPDATE SET
           channel = excluded.channel,
           remind_24h = excluded.remind_24h,
           remind_12h = excluded.remind_12h,
           remind_6h = excluded.remind_6h,
           remind_3h = excluded.remind_3h,
           remind_1h = excluded.remind_1h,
           opt_out_non_essential = excluded.opt_out_non_essential,
           updated_at = datetime('now')`
      ).run(
        req.auth!.sub,
        channel,
        remind24h,
        remind12h,
        remind6h,
        remind3h,
        remind1h,
        optOutNonEssential
      );

      const prefs = db
        .prepare('SELECT * FROM notification_preferences WHERE citizen_id = ?')
        .get(req.auth!.sub);
      res.json({ preferences: prefs });
    }
  );

  // ------------------------------------------------------------------
  // Civic Issue Reporting & Verified Reward Points
  // ------------------------------------------------------------------
  router.post(
    '/civic-reports',
    requireAuth('citizen'),
    (req: Request, res: Response, next) => {
      uploadReportPhotos.array('photos', 3)(req, res, (err) => {
        if (err) {
          res.status(400).json({ error: err.message || 'Invalid file upload.' });
          return;
        }
        next();
      });
    },
    async (req: AuthenticatedRequest, res: Response) => {
      const category = String(req.body?.category || '').trim();
      const title = String(req.body?.title || '').trim();
      const description = String(req.body?.description || '').trim();
      const locationAddress = String(req.body?.locationAddress || '').trim();
      const contactPreference = ['email', 'mobile', 'none'].includes(
        String(req.body?.contactPreference)
      )
        ? String(req.body.contactPreference)
        : 'email';
      const reportedAt = String(req.body?.reportedAt || new Date().toISOString());
      const latitude = req.body?.latitude ? Number(req.body.latitude) : null;
      const longitude = req.body?.longitude ? Number(req.body.longitude) : null;

      if (!category || !title || !description || !locationAddress) {
        res.status(400).json({
          error: 'Category, title, description, and location details are required.',
        });
        return;
      }

      if (
        (latitude !== null && (Number.isNaN(latitude) || latitude < -90 || latitude > 90)) ||
        (longitude !== null && (Number.isNaN(longitude) || longitude < -180 || longitude > 180))
      ) {
        res.status(400).json({ error: 'Invalid geographic coordinates.' });
        return;
      }

      const countRow = db.prepare('SELECT COUNT(*) as c FROM civic_reports').get() as { c: number };
      const reportCode = `CR-DCC-${String(countRow.c + 1).padStart(3, '0')}`;

      const insertRes = db
        .prepare(
          `INSERT INTO civic_reports
            (report_code, citizen_id, category, title, description, latitude, longitude, location_address, contact_preference, reported_at, status)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'submitted')`
        )
        .run(
          reportCode,
          req.auth!.sub,
          category,
          title,
          description,
          latitude,
          longitude,
          locationAddress,
          contactPreference,
          reportedAt
        );
      const reportId = Number(insertRes.lastInsertRowid);

      const files = (req.files as Express.Multer.File[]) || [];
      for (const file of files) {
        const publicPath = `/uploads/reports/${path.basename(file.filename)}`;
        db.prepare(
          'INSERT INTO civic_report_images (report_id, file_path, mime_type, file_size_bytes) VALUES (?, ?, ?, ?)'
        ).run(reportId, publicPath, file.mimetype, file.size);
      }

      io.to('staff').emit('civic_report:created', { id: reportId, reportCode, title, category });
      res.status(201).json({
        message: 'Civic issue report submitted for municipal verification.',
        report: { id: reportId, report_code: reportCode, status: 'submitted' },
      });
    }
  );

  router.get('/civic-reports/my', requireAuth('citizen'), (req: AuthenticatedRequest, res: Response) => {
    const reports = db
      .prepare('SELECT * FROM civic_reports WHERE citizen_id = ? ORDER BY id DESC')
      .all(req.auth!.sub) as Array<Record<string, unknown>>;

    const imgs = db.prepare('SELECT * FROM civic_report_images').all() as Array<Record<string, unknown>>;
    const byReport: Record<number, Array<Record<string, unknown>>> = {};
    for (const img of imgs) {
      const rid = Number(img.report_id);
      if (!byReport[rid]) byReport[rid] = [];
      byReport[rid].push(img);
    }

    res.json({
      reports: reports.map((r) => ({ ...r, images: byReport[Number(r.id)] || [] })),
    });
  });

  router.get(
    '/admin/civic-reports',
    requireAuth('staff'),
    requireStaffRole('super_admin', 'department_admin', 'supervisor', 'counter_operator'),
    (_req: AuthenticatedRequest, res: Response) => {
      const reports = db
        .prepare(
          `SELECT cr.*, c.first_name, c.last_name, c.email as citizen_email, c.mobile as citizen_mobile
           FROM civic_reports cr
           JOIN citizens c ON c.id = cr.citizen_id
           ORDER BY cr.id DESC`
        )
        .all() as Array<Record<string, unknown>>;

      const imgs = db.prepare('SELECT * FROM civic_report_images').all() as Array<Record<string, unknown>>;
      const byReport: Record<number, Array<Record<string, unknown>>> = {};
      for (const img of imgs) {
        const rid = Number(img.report_id);
        if (!byReport[rid]) byReport[rid] = [];
        byReport[rid].push(img);
      }

      res.json({
        reports: reports.map((r) => ({ ...r, images: byReport[Number(r.id)] || [] })),
      });
    }
  );

  router.put(
    '/admin/civic-reports/:id/status',
    requireAuth('staff'),
    requireStaffRole('super_admin', 'department_admin', 'supervisor'),
    async (req: AuthenticatedRequest, res: Response) => {
      const reportId = Number(req.params.id);
      const status = String(req.body?.status || '');
      const rejectionReason = req.body?.rejectionReason ? String(req.body.rejectionReason).trim() : null;
      const requestedPoints = req.body?.points !== undefined ? Number(req.body.points) : 25;

      const validStatuses = [
        'submitted',
        'under_review',
        'verified',
        'assigned',
        'in_progress',
        'resolved',
        'rejected',
      ];
      if (!validStatuses.includes(status)) {
        res.status(400).json({ error: 'Invalid report status.' });
        return;
      }
      if (status === 'rejected' && !rejectionReason) {
        res.status(400).json({ error: 'Rejection reason is required when rejecting a civic report.' });
        return;
      }

      const report = db
        .prepare(
          `SELECT cr.*, c.first_name, c.email, c.mobile
           FROM civic_reports cr
           JOIN citizens c ON c.id = cr.citizen_id
           WHERE cr.id = ?`
        )
        .get(reportId) as Record<string, unknown> | undefined;

      if (!report) {
        res.status(404).json({ error: 'Civic report not found.' });
        return;
      }

      let pointsAwardedThisAction = 0;
      const existingPoints = Number(report.points_awarded || 0);

      db.exec('BEGIN;');
      try {
        if (status === 'verified' && existingPoints === 0) {
          const safePts = Math.min(100, Math.max(5, Number.isFinite(requestedPoints) ? requestedPoints : 25));
          pointsAwardedThisAction = safePts;
          db.prepare('UPDATE citizens SET reward_points = reward_points + ? WHERE id = ?').run(
            safePts,
            Number(report.citizen_id)
          );
          db.prepare(
            'INSERT INTO reward_transactions (citizen_id, report_id, points, reason, awarded_by_staff_id) VALUES (?, ?, ?, ?, ?)'
          ).run(
            Number(report.citizen_id),
            reportId,
            safePts,
            `Verified civic report ${report.report_code}: ${report.title}`,
            req.auth!.sub
          );
        }

        db.prepare(
          `UPDATE civic_reports
           SET status = ?,
               rejection_reason = ?,
               points_awarded = points_awarded + ?,
               verified_by_staff_id = CASE WHEN ? = 'verified' THEN ? ELSE verified_by_staff_id END,
               updated_at = datetime('now')
           WHERE id = ?`
        ).run(
          status,
          status === 'rejected' ? rejectionReason : null,
          pointsAwardedThisAction,
          status,
          req.auth!.sub,
          reportId
        );

        logAudit(db, 'staff', req.auth!.sub, 'update_civic_report_status', 'civic_report', reportId, {
          status,
          pointsAwardedThisAction,
          rejectionReason,
        });

        db.exec('COMMIT;');
      } catch (err) {
        db.exec('ROLLBACK;');
        throw err;
      }

      if (status === 'verified' || status === 'resolved' || status === 'rejected') {
        await dispatchNotification(db, io, {
          citizenId: Number(report.citizen_id),
          toEmail: String(report.email),
          toMobile: String(report.mobile),
          preferredChannel: 'email',
          notificationType: 'civic_report_update',
          subject: `Civic Report ${report.report_code} Update: ${status.toUpperCase()}`,
          body:
            status === 'rejected'
              ? `Hello ${report.first_name}, your civic report ${report.report_code} was reviewed and could not be verified. Reason: ${rejectionReason}`
              : `Hello ${report.first_name}, your civic report ${report.report_code} status is now '${status}'.${pointsAwardedThisAction > 0 ? ` You were awarded ${pointsAwardedThisAction} civic contribution reward points.` : ''}`,
        });
      }

      res.json({
        message: 'Civic report status updated.',
        pointsAwarded: pointsAwardedThisAction,
      });
    }
  );

  // ------------------------------------------------------------------
  // Admin Dashboard, Configuration, Reports & IoT Monitoring
  // ------------------------------------------------------------------
  router.get(
    '/admin/dashboard',
    requireAuth('staff'),
    requireStaffRole('super_admin', 'department_admin', 'counter_operator', 'supervisor'),
    (_req: AuthenticatedRequest, res: Response) => {
      const today = new Date().toISOString().slice(0, 10);

      const snapshot = buildPublicQueueSnapshot(db);
      const pendingPriority = db
        .prepare(
          `SELECT pr.*, t.token_number, t.appointment_date, t.slot_label, t.department_id,
                  c.first_name, c.last_name, c.age, c.mobile, d.name_en as dept_name_en, s.name_en as service_name_en
           FROM priority_requests pr
           JOIN tokens t ON t.id = pr.token_id
           JOIN citizens c ON c.id = pr.citizen_id
           JOIN departments d ON d.id = t.department_id
           JOIN services s ON s.id = t.service_id
           WHERE pr.status = 'pending'
           ORDER BY pr.id ASC`
        )
        .all();

      const allTodayTokens = db
        .prepare(
          `SELECT t.*, c.first_name, c.last_name, c.mobile, d.code as dept_code, d.name_en as dept_name_en,
                  s.name_en as service_name_en, ct.counter_number
           FROM tokens t
           JOIN citizens c ON c.id = t.citizen_id
           JOIN departments d ON d.id = t.department_id
           JOIN services s ON s.id = t.service_id
           LEFT JOIN counters ct ON ct.id = t.counter_id
           WHERE t.appointment_date = ?
           ORDER BY t.daily_sequence ASC`
        )
        .all(today);

      const departments = db.prepare('SELECT * FROM departments ORDER BY id ASC').all();
      const services = db.prepare('SELECT * FROM services ORDER BY id ASC').all();
      const serviceDocuments = db
        .prepare('SELECT * FROM service_documents ORDER BY service_id ASC, sort_order ASC')
        .all();
      const schedules = db.prepare('SELECT * FROM office_schedules ORDER BY id ASC').all();
      const devices = db
        .prepare(
          `SELECT dv.*, ct.counter_number, ct.label as counter_label
           FROM devices dv
           LEFT JOIN counters ct ON ct.id = dv.counter_id
           ORDER BY dv.id ASC`
        )
        .all();

      const auditLogs = db
        .prepare('SELECT * FROM audit_logs ORDER BY id DESC LIMIT 30')
        .all();

      const completedToday = (
        db
          .prepare(
            "SELECT COUNT(*) as c FROM tokens WHERE appointment_date = ? AND status = 'completed'"
          )
          .get(today) as { c: number }
      ).c;

      const openReports = (
        db
          .prepare(
            "SELECT COUNT(*) as c FROM civic_reports WHERE status IN ('submitted', 'under_review', 'verified', 'assigned', 'in_progress')"
          )
          .get() as { c: number }
      ).c;

      res.json({
        snapshot,
        pendingPriority,
        allTodayTokens,
        departments,
        services,
        serviceDocuments,
        schedules,
        devices,
        auditLogs,
        kpis: {
          waitingCount: snapshot.stats.totalWaiting,
          servingCount: snapshot.stats.totalServing,
          completedToday,
          pendingPriorityCount: pendingPriority.length,
          openReportsCount: openReports,
        },
      });
    }
  );

  router.get(
    '/admin/reports/summary',
    requireAuth('staff'),
    requireStaffRole('super_admin'),
    (req: AuthenticatedRequest, res: Response) => {
      const period = String(req.query.period || 'daily');
      let dateFilterSql = "date(t.appointment_date) = date('now')";
      if (period === 'weekly') {
        dateFilterSql = "date(t.appointment_date) >= date('now', '-7 days')";
      } else if (period === 'monthly') {
        dateFilterSql = "date(t.appointment_date) >= date('now', '-30 days')";
      }

      const byDepartment = db
        .prepare(
          `SELECT d.code, d.name_en,
                  COUNT(t.id) as total_tokens,
                  SUM(CASE WHEN t.status = 'completed' THEN 1 ELSE 0 END) as completed_tokens,
                  SUM(CASE WHEN t.priority_verified = 1 THEN 1 ELSE 0 END) as priority_tokens,
                  ROUND(AVG(t.estimated_wait_min), 1) as avg_wait_min
           FROM departments d
           LEFT JOIN tokens t ON t.department_id = d.id AND ${dateFilterSql}
           GROUP BY d.id`
        )
        .all();

      const byCounter = db
        .prepare(
          `SELECT ct.counter_number, ct.label, ct.status,
                  COUNT(t.id) as handled_tokens,
                  SUM(CASE WHEN t.status = 'completed' THEN 1 ELSE 0 END) as completed_tokens
           FROM counters ct
           LEFT JOIN tokens t ON t.counter_id = ct.id AND ${dateFilterSql}
           GROUP BY ct.id
           ORDER BY ct.counter_number ASC`
        )
        .all();

      const byPriority = db
        .prepare(
          `SELECT priority_category, COUNT(*) as total
           FROM tokens t
           WHERE ${dateFilterSql}
           GROUP BY priority_category`
        )
        .all();

      const notificationStats = db
        .prepare(
          `SELECT channel, delivery_status, COUNT(*) as total
           FROM notifications
           GROUP BY channel, delivery_status`
        )
        .all();

      const civicReportStats = db
        .prepare(
          `SELECT status, COUNT(*) as total, COALESCE(SUM(points_awarded), 0) as points_total
           FROM civic_reports
           GROUP BY status`
        )
        .all();

      res.json({
        period,
        byDepartment,
        byCounter,
        byPriority,
        notificationStats,
        civicReportStats,
      });
    }
  );

  router.get(
    '/admin/reports/export',
    requireAuth('staff'),
    requireStaffRole('super_admin'),
    (_req: AuthenticatedRequest, res: Response) => {
      const rows = db
        .prepare(
          `SELECT t.token_number, t.appointment_date, t.slot_label, t.status, t.priority_category,
                  t.priority_verified, t.estimated_wait_min, d.code as department_code,
                  s.name_en as service_name, ct.counter_number
           FROM tokens t
           JOIN departments d ON d.id = t.department_id
           JOIN services s ON s.id = t.service_id
           LEFT JOIN counters ct ON ct.id = t.counter_id
           ORDER BY t.id DESC
           LIMIT 500`
        )
        .all() as Array<Record<string, unknown>>;

      const header =
        'Token Number,Date,Slot,Status,Priority Category,Priority Verified,Est Wait (min),Department,Service,Counter\n';
      const csvBody = rows
        .map((r) =>
          [
            r.token_number,
            r.appointment_date,
            `"${String(r.slot_label || '')}"`,
            r.status,
            r.priority_category,
            r.priority_verified === 1 ? 'Yes' : 'No',
            r.estimated_wait_min,
            r.department_code,
            `"${String(r.service_name || '').replace(/"/g, '""')}"`,
            r.counter_number || '',
          ].join(',')
        )
        .join('\n');

      res.setHeader('Content-Type', 'text/csv; charset=utf-8');
      res.setHeader('Content-Disposition', 'attachment; filename="civicqueue-analytics.csv"');
      res.send(header + csvBody);
    }
  );

  router.post(
    '/admin/departments',
    requireAuth('staff'),
    requireStaffRole('super_admin'),
    (req: AuthenticatedRequest, res: Response) => {
      const code = String(req.body?.code || '').trim().toUpperCase().slice(0, 6);
      const nameEn = String(req.body?.nameEn || '').trim();
      const nameHi = String(req.body?.nameHi || nameEn).trim();
      const nameKn = String(req.body?.nameKn || nameEn).trim();
      const descriptionEn = String(req.body?.descriptionEn || '').trim();

      if (!code || !nameEn) {
        res.status(400).json({ error: 'Department code and English name are required.' });
        return;
      }

      const result = db
        .prepare(
          'INSERT INTO departments (code, name_en, name_hi, name_kn, description_en, is_active) VALUES (?, ?, ?, ?, ?, 1)'
        )
        .run(code, nameEn, nameHi, nameKn, descriptionEn);

      logAudit(db, 'staff', req.auth!.sub, 'create_department', 'department', Number(result.lastInsertRowid), {
        code,
        nameEn,
      });
      res.status(201).json({ id: Number(result.lastInsertRowid), code, name_en: nameEn });
    }
  );

  router.post(
    '/admin/services',
    requireAuth('staff'),
    requireStaffRole('super_admin', 'department_admin'),
    (req: AuthenticatedRequest, res: Response) => {
      const departmentId = Number(req.body?.departmentId);
      const code = String(req.body?.code || '').trim().toUpperCase();
      const nameEn = String(req.body?.nameEn || '').trim();
      const nameHi = String(req.body?.nameHi || nameEn).trim();
      const nameKn = String(req.body?.nameKn || nameEn).trim();
      const descriptionEn = String(req.body?.descriptionEn || '').trim();
      const descriptionHi = String(req.body?.descriptionHi || descriptionEn).trim();
      const descriptionKn = String(req.body?.descriptionKn || descriptionEn).trim();
      const duration = Math.max(5, Number(req.body?.estimatedDurationMin || 15));

      if (!departmentId || !code || !nameEn) {
        res.status(400).json({ error: 'Department, service code, and name are required.' });
        return;
      }

      const result = db
        .prepare(
          `INSERT INTO services
            (department_id, code, name_en, name_hi, name_kn, description_en, description_hi, description_kn, estimated_duration_min, is_active)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 1)`
        )
        .run(
          departmentId,
          code,
          nameEn,
          nameHi,
          nameKn,
          descriptionEn,
          descriptionHi,
          descriptionKn,
          duration
        );
      res.status(201).json({ id: Number(result.lastInsertRowid) });
    }
  );

  router.put(
    '/admin/services/:id/documents',
    requireAuth('staff'),
    requireStaffRole('super_admin', 'department_admin'),
    (req: AuthenticatedRequest, res: Response) => {
      const serviceId = Number(req.params.id);
      const documents = Array.isArray(req.body?.documents) ? req.body.documents : [];

      db.exec('BEGIN;');
      try {
        db.prepare('DELETE FROM service_documents WHERE service_id = ?').run(serviceId);
        const ins = db.prepare(
          'INSERT INTO service_documents (service_id, doc_en, doc_hi, doc_kn, is_mandatory, sort_order) VALUES (?, ?, ?, ?, ?, ?)'
        );
        documents.forEach((doc: Record<string, unknown>, idx: number) => {
          const docEn = String(doc.doc_en || doc.docEn || '').trim();
          if (!docEn) return;
          ins.run(
            serviceId,
            docEn,
            String(doc.doc_hi || doc.docHi || docEn).trim(),
            String(doc.doc_kn || doc.docKn || docEn).trim(),
            doc.is_mandatory === false || doc.is_mandatory === 0 ? 0 : 1,
            idx + 1
          );
        });
        db.exec('COMMIT;');
      } catch (err) {
        db.exec('ROLLBACK;');
        throw err;
      }

      logAudit(db, 'staff', req.auth!.sub, 'update_service_documents', 'service', serviceId);
      res.json({ ok: true });
    }
  );

  router.post(
    '/admin/counters',
    requireAuth('staff'),
    requireStaffRole('super_admin'),
    (req: AuthenticatedRequest, res: Response) => {
      const departmentId = Number(req.body?.departmentId);
      const counterNumber = String(req.body?.counterNumber || '').trim().padStart(2, '0');
      const label = String(req.body?.label || '').trim();
      const supportsPriority = req.body?.supportsPriority !== false ? 1 : 0;

      if (!departmentId || !counterNumber || !label) {
        res.status(400).json({ error: 'Department, counter number, and label are required.' });
        return;
      }

      const result = db
        .prepare(
          "INSERT INTO counters (department_id, counter_number, label, status, supports_priority) VALUES (?, ?, ?, 'active', ?)"
        )
        .run(departmentId, counterNumber, label, supportsPriority);
      const counterId = Number(result.lastInsertRowid);

      const deptServices = db
        .prepare('SELECT id FROM services WHERE department_id = ?')
        .all(departmentId) as Array<{ id: number }>;
      for (const s of deptServices) {
        db.prepare('INSERT OR IGNORE INTO counter_assignments (counter_id, service_id) VALUES (?, ?)').run(
          counterId,
          s.id
        );
      }

      emitQueueUpdate();
      res.status(201).json({ id: counterId, counter_number: counterNumber, label });
    }
  );

  router.put(
    '/admin/counters/:id',
    requireAuth('staff'),
    requireStaffRole('super_admin'),
    (req: AuthenticatedRequest, res: Response) => {
      const counterId = Number(req.params.id);
      const counter = db.prepare('SELECT * FROM counters WHERE id = ?').get(counterId) as
        | Record<string, unknown>
        | undefined;
      if (!counter) {
        res.status(404).json({ error: 'Counter not found.' });
        return;
      }

      const status = ['active', 'paused', 'inactive'].includes(String(req.body?.status))
        ? String(req.body.status)
        : String(counter.status);
      const supportsPriority =
        req.body?.supportsPriority !== undefined
          ? req.body.supportsPriority
            ? 1
            : 0
          : Number(counter.supports_priority);
      const label = req.body?.label ? String(req.body.label).trim() : String(counter.label);

      db.prepare('UPDATE counters SET status = ?, supports_priority = ?, label = ? WHERE id = ?').run(
        status,
        supportsPriority,
        label,
        counterId
      );

      logAudit(db, 'staff', req.auth!.sub, 'update_counter', 'counter', counterId, {
        status,
        supportsPriority,
      });
      emitQueueUpdate();
      res.json({ ok: true });
    }
  );

  router.put(
    '/admin/priority-policy',
    requireAuth('staff'),
    requireStaffRole('super_admin'),
    (req: AuthenticatedRequest, res: Response) => {
      const seniorMinAge = Math.min(80, Math.max(55, Number(req.body?.seniorMinAge || 60)));
      const maxConsecutive = Math.min(
        5,
        Math.max(1, Number(req.body?.maxConsecutivePriorityCalls || 2))
      );
      const maxGeneralWait = Math.min(
        120,
        Math.max(15, Number(req.body?.maxGeneralWaitGuardMin || 45))
      );

      setSetting(db, 'senior_min_age', String(seniorMinAge));
      setSetting(db, 'max_consecutive_priority', String(maxConsecutive));
      setSetting(db, 'max_general_wait_min', String(maxGeneralWait));

      logAudit(db, 'staff', req.auth!.sub, 'update_priority_policy', 'system_settings', 'policy', {
        seniorMinAge,
        maxConsecutive,
        maxGeneralWait,
      });

      emitQueueUpdate();
      res.json({ policy: getPriorityPolicy(db) });
    }
  );

  router.put(
    '/admin/schedules/:id',
    requireAuth('staff'),
    requireStaffRole('super_admin', 'supervisor'),
    (req: AuthenticatedRequest, res: Response) => {
      const id = Number(req.params.id);
      const isHoliday = req.body?.isHoliday ? 1 : 0;
      const holidayReason = req.body?.holidayReason ? String(req.body.holidayReason) : null;
      const openTime = String(req.body?.openTime || '10:00:00');
      const closeTime = String(req.body?.closeTime || '17:30:00');
      const maxTokensPerSlot = Math.max(1, Number(req.body?.maxTokensPerSlot || 12));

      db.prepare(
        `UPDATE office_schedules
         SET is_holiday = ?, holiday_reason = ?, open_time = ?, close_time = ?, max_tokens_per_slot = ?
         WHERE id = ?`
      ).run(isHoliday, holidayReason, openTime, closeTime, maxTokensPerSlot, id);

      res.json({ ok: true });
    }
  );

  // ------------------------------------------------------------------
  // IoT ESP32 Authenticated Endpoints & Admin Simulator
  // ------------------------------------------------------------------
  router.post('/iot/heartbeat', (req: Request, res: Response) => {
    const deviceUid = String(req.headers['x-device-id'] || '');
    const deviceKey = String(req.headers['x-device-key'] || '');

    if (!verifyDeviceCredentials(db, deviceUid, deviceKey)) {
      res.status(401).json({ error: 'Unauthorized ESP32 device credentials.' });
      return;
    }

    const firmware = req.body?.firmwareVersion ? String(req.body.firmwareVersion) : undefined;
    db.prepare(
      `UPDATE devices
       SET status = 'online',
           last_heartbeat_at = datetime('now'),
           firmware_version = COALESCE(?, firmware_version)
       WHERE device_uid = ?`
    ).run(firmware ?? null, deviceUid);

    io.to('staff').emit('iot:device_status', { deviceUid, status: 'online' });
    res.json({ ok: true, serverTime: new Date().toISOString() });
  });

  router.get('/iot/display', (req: Request, res: Response) => {
    const deviceUid = String(req.headers['x-device-id'] || '');
    const deviceKey = String(req.headers['x-device-key'] || '');

    if (!verifyDeviceCredentials(db, deviceUid, deviceKey)) {
      res.status(401).json({ error: 'Unauthorized ESP32 device credentials.' });
      return;
    }

    const device = db
      .prepare('SELECT * FROM devices WHERE device_uid = ?')
      .get(deviceUid) as Record<string, unknown>;
    const today = new Date().toISOString().slice(0, 10);

    const activeToken = device.counter_id
      ? (db
          .prepare(
            `SELECT t.token_number, ct.counter_number
             FROM tokens t
             JOIN counters ct ON ct.id = t.counter_id
             WHERE t.counter_id = ? AND t.appointment_date = ? AND t.status IN ('serving', 'called')
             ORDER BY t.called_at DESC LIMIT 1`
          )
          .get(Number(device.counter_id), today) as
          | { token_number: string; counter_number: string }
          | undefined)
      : (db
          .prepare(
            `SELECT t.token_number, ct.counter_number
             FROM tokens t
             JOIN counters ct ON ct.id = t.counter_id
             WHERE t.appointment_date = ? AND t.status IN ('serving', 'called')
             ORDER BY t.called_at DESC LIMIT 1`
          )
          .get(today) as { token_number: string; counter_number: string } | undefined);

    if (!activeToken) {
      res.json({
        line1: 'CIVICQUEUE',
        line2: 'DAVANGERE CORP',
        line3: 'PLEASE WAIT',
        line4: 'READY FOR NEXT',
        tokenNumber: null,
        counterNumber: null,
      });
      return;
    }

    res.json(formatOledAndSpeechPayload(activeToken.token_number, activeToken.counter_number));
  });

  router.post(
    '/admin/devices/:uid/simulate-status',
    requireAuth('staff'),
    requireStaffRole('super_admin', 'supervisor', 'counter_operator'),
    (req: AuthenticatedRequest, res: Response) => {
      const uid = String(req.params.uid);
      const status = req.body?.status === 'offline' ? 'offline' : 'online';
      db.prepare("UPDATE devices SET status = ?, last_heartbeat_at = datetime('now') WHERE device_uid = ?").run(
        status,
        uid
      );
      io.to('staff').emit('iot:device_status', { deviceUid: uid, status });
      res.json({ ok: true, deviceUid: uid, status });
    }
  );

  return router;
}

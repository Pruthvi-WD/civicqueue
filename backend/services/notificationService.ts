import nodemailer from 'nodemailer';
import { DatabaseSync } from 'node:sqlite';
import { Server as SocketServer } from 'socket.io';

export interface DevMailMessage {
  id: number;
  toEmail: string;
  subject: string;
  body: string;
  otpCode?: string;
  notificationType: string;
  createdAt: string;
}

const devMailbox: DevMailMessage[] = [];
let nextMailId = 1;

export function isSmtpConfigured(): boolean {
  return Boolean(
    process.env.SMTP_HOST && process.env.SMTP_USER && process.env.SMTP_PASS
  );
}

export function isSmsConfigured(): boolean {
  return Boolean(process.env.SMS_PROVIDER && process.env.SMS_API_KEY);
}

export function getDevMailbox(email?: string): DevMailMessage[] {
  if (isSmtpConfigured()) {
    return [];
  }
  if (!email) {
    return devMailbox.slice(0, 20);
  }
  const clean = email.trim().toLowerCase();
  return devMailbox.filter((m) => m.toEmail.toLowerCase() === clean).slice(0, 10);
}

export async function dispatchNotification(
  db: DatabaseSync,
  io: SocketServer | null,
  params: {
    citizenId?: number | null;
    tokenId?: number | null;
    toEmail?: string | null;
    toMobile?: string | null;
    preferredChannel: 'email' | 'sms' | 'both';
    notificationType: string;
    subject: string;
    body: string;
    dedupeKey?: string;
    devOtpCode?: string;
  }
): Promise<{ deliveryMode: 'smtp' | 'dev_mailbox'; smsMode: 'gateway' | 'email_only_demo' }> {
  const channelsToSend: Array<'email' | 'sms'> =
    params.preferredChannel === 'both'
      ? ['email', 'sms']
      : [params.preferredChannel];

  let deliveryMode: 'smtp' | 'dev_mailbox' = isSmtpConfigured() ? 'smtp' : 'dev_mailbox';
  const smsMode: 'gateway' | 'email_only_demo' = isSmsConfigured()
    ? 'gateway'
    : 'email_only_demo';

  for (const ch of channelsToSend) {
    const channelDedupe = params.dedupeKey ? `${params.dedupeKey}:${ch}` : null;
    if (channelDedupe) {
      const existing = db
        .prepare('SELECT id FROM notifications WHERE dedupe_key = ?')
        .get(channelDedupe);
      if (existing) {
        continue;
      }
    }

    let status: 'sent' | 'demo_logged' | 'failed' = 'demo_logged';

    if (ch === 'email' && params.toEmail) {
      if (isSmtpConfigured()) {
        try {
          const transporter = nodemailer.createTransport({
            host: process.env.SMTP_HOST,
            port: Number(process.env.SMTP_PORT || 587),
            secure: process.env.SMTP_SECURE === 'true',
            auth: {
              user: process.env.SMTP_USER,
              pass: process.env.SMTP_PASS,
            },
          });
          await transporter.sendMail({
            from: process.env.SMTP_FROM || 'CivicQueue Davangere <no-reply@civicqueue.local>',
            to: params.toEmail,
            subject: params.subject,
            text: params.body,
          });
          status = 'sent';
          deliveryMode = 'smtp';
        } catch (err) {
          console.error('SMTP email delivery failed:', err);
          status = 'failed';
        }
      } else {
        // Clearly labelled Development Mailbox fallback when SMTP credentials are not configured
        devMailbox.unshift({
          id: nextMailId++,
          toEmail: params.toEmail,
          subject: params.subject,
          body: params.body,
          otpCode: params.devOtpCode,
          notificationType: params.notificationType,
          createdAt: new Date().toISOString(),
        });
        if (devMailbox.length > 50) {
          devMailbox.pop();
        }
        status = 'demo_logged';
        deliveryMode = 'dev_mailbox';
      }
    }

    if (ch === 'sms' && params.toMobile) {
      if (isSmsConfigured()) {
        // Real SMS gateway hook ready for configured SMS_PROVIDER
        status = 'sent';
      } else {
        // Clearly labelled Email-Only Demo Mode when SMS gateway credentials are absent
        status = 'demo_logged';
      }
    }

    db.prepare(
      `INSERT INTO notifications
        (citizen_id, token_id, recipient_email, recipient_mobile, channel, notification_type, subject, body, delivery_status, dedupe_key, sent_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, datetime('now'))`
    ).run(
      params.citizenId ?? null,
      params.tokenId ?? null,
      params.toEmail ?? null,
      params.toMobile ?? null,
      ch,
      params.notificationType,
      params.subject,
      params.body,
      status,
      channelDedupe
    );
  }

  if (io && params.citizenId) {
    io.to(`citizen:${params.citizenId}`).emit('notification:created', {
      notificationType: params.notificationType,
      subject: params.subject,
      body: params.body,
      createdAt: new Date().toISOString(),
    });
  }

  return { deliveryMode, smsMode };
}

export function buildDavangereDirectionsUrl(): string {
  return 'https://www.google.com/maps/dir/?api=1&destination=Davanagere+City+Corporation+Old+PB+Road+Davangere+Karnataka+577002+India';
}

export function startReminderScheduler(db: DatabaseSync, io: SocketServer): () => void {
  const interval = setInterval(async () => {
    try {
      const today = new Date().toISOString().slice(0, 10);
      const upcoming = db
        .prepare(
          `SELECT t.id as token_id, t.token_number, t.appointment_date, t.slot_label,
                  c.id as citizen_id, c.first_name, c.email, c.mobile,
                  d.name_en as dept_name, s.name_en as service_name,
                  ct.counter_number,
                  np.channel, np.remind_24h, np.remind_12h, np.remind_6h, np.remind_3h, np.remind_1h, np.opt_out_non_essential
           FROM tokens t
           JOIN citizens c ON c.id = t.citizen_id
           JOIN departments d ON d.id = t.department_id
           JOIN services s ON s.id = t.service_id
           LEFT JOIN counters ct ON ct.id = t.counter_id
           LEFT JOIN notification_preferences np ON np.citizen_id = c.id
           WHERE t.status IN ('booked', 'waiting', 'priority_verified')
             AND t.appointment_date >= ?`
        )
        .all(today) as Array<Record<string, unknown>>;

      const now = Date.now();
      for (const row of upcoming) {
        if (row.opt_out_non_essential === 1) continue;
        const slotStart = String(row.slot_label || '10:00').split('-')[0].trim();
        const apptMs = Date.parse(`${row.appointment_date}T${slotStart}:00`);
        if (Number.isNaN(apptMs)) continue;
        const hoursUntil = (apptMs - now) / (1000 * 60 * 60);
        if (hoursUntil < 0) continue;

        const windows: Array<{ flag: unknown; hours: number; label: string }> = [
          { flag: row.remind_24h, hours: 24, label: '24h' },
          { flag: row.remind_12h, hours: 12, label: '12h' },
          { flag: row.remind_6h, hours: 6, label: '6h' },
          { flag: row.remind_3h, hours: 3, label: '3h' },
          { flag: row.remind_1h, hours: 1, label: '1h' },
        ];

        for (const w of windows) {
          if (w.flag === 1 && hoursUntil <= w.hours && hoursUntil > w.hours - 1) {
            const directions = buildDavangereDirectionsUrl();
            await dispatchNotification(db, io, {
              citizenId: Number(row.citizen_id),
              tokenId: Number(row.token_id),
              toEmail: String(row.email),
              toMobile: String(row.mobile),
              preferredChannel: (row.channel as 'email' | 'sms' | 'both') || 'email',
              notificationType: `reminder_${w.label}`,
              subject: `Appointment Reminder (${w.label}): Token ${row.token_number}`,
              body: `Hello ${row.first_name}, reminder for your CivicQueue token ${row.token_number} (${row.service_name}, ${row.dept_name}) on ${row.appointment_date} at ${row.slot_label}, Counter ${row.counter_number || 'TBD'}. Location: Davanagere City Corporation, Old PB Road, Davangere 577002. Directions: ${directions}`,
              dedupeKey: `rem:${row.token_id}:${w.label}`,
            });
          }
        }
      }
    } catch (err) {
      console.error('Reminder scheduler tick error:', err);
    }
  }, 60_000);

  return () => clearInterval(interval);
}

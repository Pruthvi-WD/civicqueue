import assert from 'node:assert/strict';
import { once } from 'node:events';
import { DatabaseSync } from 'node:sqlite';
import express from 'express';
import type { Server } from 'socket.io';
import { test } from 'node:test';
import { createApiRouter } from './api.ts';

test('citizen registration creates an active account without email OTP and permits login', async (t) => {
  const previousSessionSecret = process.env.SESSION_SECRET;
  process.env.SESSION_SECRET = 'test-session-secret-that-is-at-least-32-characters';

  const db = new DatabaseSync(':memory:');
  db.exec(`
    CREATE TABLE citizens (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      first_name TEXT NOT NULL,
      last_name TEXT NOT NULL,
      age INTEGER NOT NULL,
      mobile TEXT NOT NULL,
      email TEXT NOT NULL UNIQUE,
      password_hash TEXT NOT NULL,
      preferred_language TEXT NOT NULL DEFAULT 'en',
      email_verified INTEGER NOT NULL DEFAULT 0,
      mobile_verified INTEGER NOT NULL DEFAULT 0,
      is_active INTEGER NOT NULL DEFAULT 0,
      reward_points INTEGER NOT NULL DEFAULT 0,
      updated_at TEXT DEFAULT (datetime('now'))
    );
    CREATE TABLE notification_preferences (
      citizen_id INTEGER NOT NULL,
      channel TEXT NOT NULL,
      PRIMARY KEY (citizen_id, channel)
    );
    CREATE TABLE audit_logs (
      actor_type TEXT NOT NULL,
      actor_id INTEGER,
      action TEXT NOT NULL,
      entity_type TEXT NOT NULL,
      entity_id TEXT,
      details TEXT
    );
  `);

  const app = express();
  app.use(express.json());
  const io = { emit: () => true } as unknown as Server;
  app.use('/api', createApiRouter(db, io));
  const server = app.listen(0, '127.0.0.1');
  await once(server, 'listening');
  const address = server.address();
  assert(address && typeof address !== 'string');
  const baseUrl = `http://127.0.0.1:${address.port}/api`;
  const registration = {
    firstName: 'Ada',
    lastName: 'Citizen',
    age: 28,
    mobile: '+919876543210',
    email: 'ada@example.com',
    password: 'StrongPassword1',
    confirmPassword: 'StrongPassword1',
    preferredLanguage: 'en',
  };

  t.after(async () => {
    await new Promise<void>((resolve, reject) => {
      server.close((error) => (error ? reject(error) : resolve()));
    });
    db.close();
    if (previousSessionSecret === undefined) {
      delete process.env.SESSION_SECRET;
    } else {
      process.env.SESSION_SECRET = previousSessionSecret;
    }
  });

  const registerResponse = await fetch(`${baseUrl}/auth/register`, {
    method: 'POST',
    headers: {
      'content-type': 'application/json',
      'x-requested-with': 'CivicQueue',
    },
    body: JSON.stringify(registration),
  });
  assert.equal(registerResponse.status, 201);
  assert.ok(registerResponse.headers.get('set-cookie'));
  const registerBody = (await registerResponse.json()) as {
    user: { id: number; email_verified: number };
  };
  assert.equal(registerBody.user.email_verified, 0);

  const citizen = db
    .prepare('SELECT is_active, email_verified FROM citizens WHERE email = ?')
    .get(registration.email) as { is_active: number; email_verified: number };
  assert.equal(citizen.is_active, 1);
  assert.equal(citizen.email_verified, 0);

  const loginResponse = await fetch(`${baseUrl}/auth/login`, {
    method: 'POST',
    headers: {
      'content-type': 'application/json',
      'x-requested-with': 'CivicQueue',
    },
    body: JSON.stringify({ email: registration.email, password: registration.password }),
  });
  assert.equal(loginResponse.status, 200);

  const duplicateResponse = await fetch(`${baseUrl}/auth/register`, {
    method: 'POST',
    headers: {
      'content-type': 'application/json',
      'x-requested-with': 'CivicQueue',
    },
    body: JSON.stringify({ ...registration, firstName: 'Overwritten' }),
  });
  assert.equal(duplicateResponse.status, 409);
  const existingCitizen = db
    .prepare('SELECT first_name FROM citizens WHERE email = ?')
    .get(registration.email) as { first_name: string };
  assert.equal(existingCitizen.first_name, 'Ada');
});

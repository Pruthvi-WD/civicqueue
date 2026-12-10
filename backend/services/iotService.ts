import crypto from 'node:crypto';
import { DatabaseSync } from 'node:sqlite';
import { Server as SocketServer } from 'socket.io';

export interface OledDisplayPayload {
  line1: string;
  line2: string;
  line3: string;
  line4: string;
  tokenNumber: string;
  counterNumber: string;
  announcementText: string;
  timestamp: string;
}

export function formatOledAndSpeechPayload(
  tokenNumber: string,
  counterNumber: string
): OledDisplayPayload {
  const spokenToken = tokenNumber.replace(/-/g, ' ');
  const numericCounter = parseInt(counterNumber, 10);
  const spokenCounter = Number.isNaN(numericCounter)
    ? counterNumber
    : String(numericCounter);

  return {
    line1: 'CIVICQUEUE',
    line2: `TOKEN: ${tokenNumber}`,
    line3: `COUNTER: ${counterNumber.padStart(2, '0')}`,
    line4: 'PLEASE PROCEED',
    tokenNumber,
    counterNumber: counterNumber.padStart(2, '0'),
    announcementText: `Token number ${spokenToken}, please proceed to counter number ${spokenCounter}.`,
    timestamp: new Date().toISOString(),
  };
}

export function verifyDeviceCredentials(
  db: DatabaseSync,
  deviceUid: string,
  rawKey: string
): boolean {
  if (!deviceUid || !rawKey) return false;
  const device = db
    .prepare('SELECT id, api_key_hash FROM devices WHERE device_uid = ?')
    .get(deviceUid) as { id: number; api_key_hash: string } | undefined;
  if (!device) return false;

  const providedHash = crypto.createHash('sha256').update(rawKey).digest('hex');
  return crypto.timingSafeEqual(
    Buffer.from(providedHash),
    Buffer.from(device.api_key_hash)
  );
}

export function broadcastTokenToIot(
  db: DatabaseSync,
  io: SocketServer,
  tokenNumber: string,
  counterNumber: string,
  counterId: number | null
): OledDisplayPayload | null {
  const payload = formatOledAndSpeechPayload(tokenNumber, counterNumber);

  // Prevent duplicate announcement for identical consecutive token on same counter
  const matchingDevice = db
    .prepare('SELECT id, last_token_announced FROM devices WHERE counter_id = ?')
    .get(counterId) as { id: number; last_token_announced: string | null } | undefined;

  if (matchingDevice && matchingDevice.last_token_announced === tokenNumber) {
    return null;
  }

  if (counterId) {
    db.prepare(
      "UPDATE devices SET last_token_announced = ?, status = 'online', last_heartbeat_at = datetime('now') WHERE counter_id = ?"
    ).run(tokenNumber, counterId);
  }
  db.prepare(
    "UPDATE devices SET last_token_announced = ? WHERE device_uid = 'ESP32-MAIN-HALL'"
  ).run(tokenNumber);

  io.emit('iot:token_called', payload);
  return payload;
}

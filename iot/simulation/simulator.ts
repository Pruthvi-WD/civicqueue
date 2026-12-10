/**
 * CivicQueue ESP32 Hardware Node CLI Simulator
 * Simulates an authenticated ESP32 + SSD1306 OLED + Speaker unit polling the backend.
 * Run: npx tsx iot/simulation/simulator.ts
 */

const BASE_URL = process.env.CIVICQUEUE_URL || 'http://localhost:3000';
const DEVICE_ID = process.env.SIM_DEVICE_ID || 'ESP32-MAIN-HALL';
const DEVICE_KEY = process.env.IOT_DEVICE_SECRET || 'civicqueue-esp32-dev-key';

let lastToken: string | null = null;

async function sendHeartbeat() {
  const res = await fetch(`${BASE_URL}/api/iot/heartbeat`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'X-Device-Id': DEVICE_ID,
      'X-Device-Key': DEVICE_KEY,
    },
    body: JSON.stringify({ firmwareVersion: '1.2.4-sim' }),
  });
  if (!res.ok) {
    console.error(`[HEARTBEAT FAIL] HTTP ${res.status}`);
  }
}

async function pollDisplay() {
  const res = await fetch(`${BASE_URL}/api/iot/display`, {
    headers: {
      'X-Device-Id': DEVICE_ID,
      'X-Device-Key': DEVICE_KEY,
    },
  });
  if (!res.ok) {
    console.error(`[DISPLAY POLL FAIL] HTTP ${res.status}`);
    return;
  }
  const data = (await res.json()) as {
    line1: string;
    line2: string;
    line3: string;
    line4: string;
    tokenNumber: string | null;
    announcementText?: string;
  };

  console.clear();
  console.log('+----------------------------------+');
  console.log(`| ${data.line1.padEnd(32)} |`);
  console.log(`| ${data.line2.padEnd(32)} |`);
  console.log(`| ${data.line3.padEnd(32)} |`);
  console.log(`| ${data.line4.padEnd(32)} |`);
  console.log('+----------------------------------+');

  if (data.tokenNumber && data.tokenNumber !== lastToken) {
    lastToken = data.tokenNumber;
    console.log(`[SPEAKER AUDIO] ${data.announcementText}`);
  }
}

async function main() {
  console.log(`Starting CivicQueue ESP32 Simulator for ${DEVICE_ID} -> ${BASE_URL}`);
  await sendHeartbeat();
  await pollDisplay();
  setInterval(() => void pollDisplay(), 3000);
  setInterval(() => void sendHeartbeat(), 30000);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});

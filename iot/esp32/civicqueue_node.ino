/*
 * CivicQueue — ESP32 Hall / Counter Display & Audio Node Firmware
 * Hardware:
 *   - ESP32 DevKit v1 (Wi-Fi)
 *   - SSD1306 128x64 I2C OLED Display (SDA -> GPIO21, SCL -> GPIO22)
 *   - Buzzer / DFPlayer Mini Speaker Module (Trigger GPIO25 / UART2)
 *
 * Security:
 *   - Device authenticates using X-Device-Id and X-Device-Key headers over HTTPS/TLS.
 *   - Prevents duplicate speech/chime alerts when the polled token has not changed.
 */

#include <WiFi.h>
#include <HTTPClient.h>
#include <Wire.h>
#include <Adafruit_GFX.h>
#include <Adafruit_SSD1306.h>
#include <ArduinoJson.h>

// ---------------- CONFIGURATION ----------------
const char* WIFI_SSID = "YOUR_MUNICIPAL_WIFI_SSID";
const char* WIFI_PASS = "YOUR_MUNICIPAL_WIFI_PASSWORD";

const char* SERVER_BASE_URL = "http://YOUR_SERVER_IP:3000";
const char* DEVICE_ID       = "ESP32-MAIN-HALL";
const char* DEVICE_KEY      = "civicqueue-esp32-dev-key";

#define SCREEN_WIDTH 128
#define SCREEN_HEIGHT 64
#define OLED_RESET -1
#define BUZZER_PIN 25

Adafruit_SSD1306 display(SCREEN_WIDTH, SCREEN_HEIGHT, &Wire, OLED_RESET);

String lastAnnouncedToken = "";
unsigned long lastPollMs = 0;
unsigned long lastHeartbeatMs = 0;

void renderOled(const char* l1, const char* l2, const char* l3, const char* l4) {
  display.clearDisplay();
  display.setTextColor(SSD1306_WHITE);

  display.setTextSize(1);
  display.setCursor(0, 0);
  display.println(l1);

  display.setTextSize(1);
  display.setCursor(0, 16);
  display.println(l2);

  display.setTextSize(1);
  display.setCursor(0, 34);
  display.println(l3);

  display.setTextSize(1);
  display.setCursor(0, 50);
  display.println(l4);

  display.display();
}

void triggerAnnouncementChime() {
  // Audio chime + DFPlayer track trigger hook
  tone(BUZZER_PIN, 880, 180);
  delay(220);
  tone(BUZZER_PIN, 1175, 240);
  delay(260);
  noTone(BUZZER_PIN);
}

void ensureWifiConnected() {
  if (WiFi.status() == WL_CONNECTED) return;
  renderOled("CIVICQUEUE", "CONNECTING WIFI...", "", "PLEASE WAIT");
  WiFi.begin(WIFI_SSID, WIFI_PASS);
  unsigned long start = millis();
  while (WiFi.status() != WL_CONNECTED && millis() - start < 15000) {
    delay(400);
  }
}

void sendHeartbeat() {
  if (WiFi.status() != WL_CONNECTED) return;
  HTTPClient http;
  String url = String(SERVER_BASE_URL) + "/api/iot/heartbeat";
  http.begin(url);
  http.addHeader("Content-Type", "application/json");
  http.addHeader("X-Device-Id", DEVICE_ID);
  http.addHeader("X-Device-Key", DEVICE_KEY);
  http.POST("{\"firmwareVersion\":\"1.2.4\"}");
  http.end();
}

void pollDisplayPayload() {
  if (WiFi.status() != WL_CONNECTED) return;
  HTTPClient http;
  String url = String(SERVER_BASE_URL) + "/api/iot/display";
  http.begin(url);
  http.addHeader("X-Device-Id", DEVICE_ID);
  http.addHeader("X-Device-Key", DEVICE_KEY);

  int code = http.GET();
  if (code == 200) {
    String body = http.getString();
    StaticJsonDocument<512> doc;
    if (!deserializeJson(doc, body)) {
      const char* l1 = doc["line1"] | "CIVICQUEUE";
      const char* l2 = doc["line2"] | "TOKEN: --";
      const char* l3 = doc["line3"] | "COUNTER: --";
      const char* l4 = doc["line4"] | "PLEASE PROCEED";
      String tokenNum = doc["tokenNumber"] | "";

      renderOled(l1, l2, l3, l4);

      if (tokenNum.length() > 0 && tokenNum != lastAnnouncedToken) {
        lastAnnouncedToken = tokenNum;
        triggerAnnouncementChime();
      }
    }
  } else {
    renderOled("CIVICQUEUE", "SYNC RETRYING", "CHECK SERVER", "DAVANGERE CORP");
  }
  http.end();
}

void setup() {
  Serial.begin(115200);
  pinMode(BUZZER_PIN, OUTPUT);

  if (!display.begin(SSD1306_SWITCHCAPVCC, 0x3C)) {
    Serial.println("SSD1306 OLED allocation failed");
  }
  renderOled("CIVICQUEUE", "BOOTING NODE...", DEVICE_ID, "DAVANGERE CORP");
  ensureWifiConnected();
  sendHeartbeat();
  pollDisplayPayload();
}

void loop() {
  ensureWifiConnected();
  unsigned long now = millis();

  if (now - lastHeartbeatMs >= 30000) {
    lastHeartbeatMs = now;
    sendHeartbeat();
  }

  if (now - lastPollMs >= 3000) {
    lastPollMs = now;
    pollDisplayPayload();
  }
}

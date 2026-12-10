import { DatabaseSync } from 'node:sqlite';
import fs from 'node:fs';
import path from 'node:path';
import bcrypt from 'bcryptjs';
import crypto from 'node:crypto';

const DATA_DIR = path.resolve(process.env.DATA_DIR || path.join(process.cwd(), 'data'));
const DB_PATH = path.join(DATA_DIR, 'civicqueue.sqlite');

let dbInstance: DatabaseSync | null = null;

export function getDb(): DatabaseSync {
  if (!dbInstance) {
    if (!fs.existsSync(DATA_DIR)) {
      fs.mkdirSync(DATA_DIR, { recursive: true });
    }
    dbInstance = new DatabaseSync(DB_PATH);
    dbInstance.exec('PRAGMA foreign_keys = ON;');
    dbInstance.exec('PRAGMA journal_mode = WAL;');
    initializeSchema(dbInstance);
    seedDatabase(dbInstance);
  }
  return dbInstance;
}

function initializeSchema(db: DatabaseSync): void {
  db.exec(`
    CREATE TABLE IF NOT EXISTS citizens (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      first_name TEXT NOT NULL,
      last_name TEXT NOT NULL,
      age INTEGER NOT NULL,
      mobile TEXT NOT NULL,
      email TEXT NOT NULL UNIQUE,
      password_hash TEXT NOT NULL,
      preferred_language TEXT NOT NULL DEFAULT 'en' CHECK(preferred_language IN ('en', 'hi', 'kn')),
      email_verified INTEGER NOT NULL DEFAULT 0,
      mobile_verified INTEGER NOT NULL DEFAULT 0,
      is_active INTEGER NOT NULL DEFAULT 0,
      reward_points INTEGER NOT NULL DEFAULT 0,
      created_at TEXT DEFAULT (datetime('now')),
      updated_at TEXT DEFAULT (datetime('now'))
    );
    CREATE INDEX IF NOT EXISTS idx_citizens_mobile ON citizens(mobile);

    CREATE TABLE IF NOT EXISTS departments (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      code TEXT NOT NULL UNIQUE,
      name_en TEXT NOT NULL,
      name_hi TEXT NOT NULL,
      name_kn TEXT NOT NULL,
      description_en TEXT,
      is_active INTEGER NOT NULL DEFAULT 1,
      created_at TEXT DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS staff_users (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      full_name TEXT NOT NULL,
      email TEXT NOT NULL UNIQUE,
      password_hash TEXT NOT NULL,
      role TEXT NOT NULL CHECK(role IN ('super_admin', 'department_admin', 'counter_operator', 'supervisor')),
      department_id INTEGER NULL REFERENCES departments(id) ON DELETE SET NULL,
      is_active INTEGER NOT NULL DEFAULT 1,
      created_at TEXT DEFAULT (datetime('now')),
      updated_at TEXT DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS services (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      department_id INTEGER NOT NULL REFERENCES departments(id) ON DELETE CASCADE,
      code TEXT NOT NULL UNIQUE,
      name_en TEXT NOT NULL,
      name_hi TEXT NOT NULL,
      name_kn TEXT NOT NULL,
      description_en TEXT NOT NULL,
      description_hi TEXT NOT NULL,
      description_kn TEXT NOT NULL,
      estimated_duration_min INTEGER NOT NULL DEFAULT 15,
      daily_capacity INTEGER NOT NULL DEFAULT 120,
      is_active INTEGER NOT NULL DEFAULT 1,
      created_at TEXT DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS service_documents (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      service_id INTEGER NOT NULL REFERENCES services(id) ON DELETE CASCADE,
      doc_en TEXT NOT NULL,
      doc_hi TEXT NOT NULL,
      doc_kn TEXT NOT NULL,
      is_mandatory INTEGER NOT NULL DEFAULT 1,
      sort_order INTEGER NOT NULL DEFAULT 1
    );

    CREATE TABLE IF NOT EXISTS counters (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      department_id INTEGER NOT NULL REFERENCES departments(id) ON DELETE CASCADE,
      counter_number TEXT NOT NULL UNIQUE,
      label TEXT NOT NULL,
      status TEXT NOT NULL DEFAULT 'active' CHECK(status IN ('active', 'paused', 'inactive')),
      supports_priority INTEGER NOT NULL DEFAULT 1,
      created_at TEXT DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS counter_assignments (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      counter_id INTEGER NOT NULL REFERENCES counters(id) ON DELETE CASCADE,
      service_id INTEGER NOT NULL REFERENCES services(id) ON DELETE CASCADE,
      staff_user_id INTEGER NULL REFERENCES staff_users(id) ON DELETE SET NULL,
      assigned_at TEXT DEFAULT (datetime('now')),
      UNIQUE(counter_id, service_id)
    );

    CREATE TABLE IF NOT EXISTS office_schedules (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      schedule_date TEXT NULL,
      day_of_week INTEGER NULL,
      is_holiday INTEGER NOT NULL DEFAULT 0,
      holiday_reason TEXT NULL,
      open_time TEXT NOT NULL DEFAULT '10:00:00',
      close_time TEXT NOT NULL DEFAULT '17:30:00',
      slot_interval_min INTEGER NOT NULL DEFAULT 30,
      max_tokens_per_slot INTEGER NOT NULL DEFAULT 12
    );

    CREATE TABLE IF NOT EXISTS appointments (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      citizen_id INTEGER NOT NULL REFERENCES citizens(id) ON DELETE CASCADE,
      service_id INTEGER NOT NULL REFERENCES services(id) ON DELETE CASCADE,
      appointment_date TEXT NOT NULL,
      slot_label TEXT NOT NULL,
      status TEXT NOT NULL DEFAULT 'confirmed' CHECK(status IN ('confirmed', 'cancelled', 'completed')),
      created_at TEXT DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS tokens (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      token_number TEXT NOT NULL UNIQUE,
      citizen_id INTEGER NOT NULL REFERENCES citizens(id) ON DELETE CASCADE,
      department_id INTEGER NOT NULL REFERENCES departments(id),
      service_id INTEGER NOT NULL REFERENCES services(id),
      counter_id INTEGER NULL REFERENCES counters(id) ON DELETE SET NULL,
      appointment_id INTEGER NULL REFERENCES appointments(id) ON DELETE SET NULL,
      appointment_date TEXT NOT NULL,
      slot_label TEXT NOT NULL,
      daily_sequence INTEGER NOT NULL,
      status TEXT NOT NULL DEFAULT 'waiting' CHECK(status IN ('booked', 'waiting', 'priority_verified', 'called', 'serving', 'completed', 'skipped', 'cancelled')),
      priority_category TEXT NOT NULL DEFAULT 'general' CHECK(priority_category IN ('general', 'senior_citizen', 'differently_abled', 'emergency')),
      priority_verified INTEGER NOT NULL DEFAULT 0,
      documents_acknowledged INTEGER NOT NULL DEFAULT 1,
      estimated_wait_min INTEGER NOT NULL DEFAULT 15,
      called_at TEXT NULL,
      serving_started_at TEXT NULL,
      completed_at TEXT NULL,
      created_at TEXT DEFAULT (datetime('now')),
      updated_at TEXT DEFAULT (datetime('now'))
    );
    CREATE INDEX IF NOT EXISTS idx_tokens_queue ON tokens(appointment_date, department_id, status);

    CREATE TABLE IF NOT EXISTS queue_events (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      token_id INTEGER NOT NULL REFERENCES tokens(id) ON DELETE CASCADE,
      event_type TEXT NOT NULL,
      from_counter_id INTEGER NULL,
      to_counter_id INTEGER NULL,
      actor_staff_id INTEGER NULL REFERENCES staff_users(id) ON DELETE SET NULL,
      notes TEXT NULL,
      created_at TEXT DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS priority_requests (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      token_id INTEGER NOT NULL REFERENCES tokens(id) ON DELETE CASCADE,
      citizen_id INTEGER NOT NULL REFERENCES citizens(id) ON DELETE CASCADE,
      category TEXT NOT NULL CHECK(category IN ('senior_citizen', 'differently_abled', 'emergency')),
      reason TEXT NULL,
      status TEXT NOT NULL DEFAULT 'pending' CHECK(status IN ('pending', 'approved', 'rejected')),
      reviewed_by_staff_id INTEGER NULL REFERENCES staff_users(id) ON DELETE SET NULL,
      review_notes TEXT NULL,
      reviewed_at TEXT NULL,
      created_at TEXT DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS otp_verifications (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      email TEXT NOT NULL,
      channel TEXT NOT NULL DEFAULT 'email' CHECK(channel IN ('email', 'sms', 'password_reset')),
      otp_hash TEXT NOT NULL,
      attempts INTEGER NOT NULL DEFAULT 0,
      max_attempts INTEGER NOT NULL DEFAULT 5,
      expires_at TEXT NOT NULL,
      last_sent_at TEXT NOT NULL,
      consumed INTEGER NOT NULL DEFAULT 0,
      created_at TEXT DEFAULT (datetime('now'))
    );
    CREATE INDEX IF NOT EXISTS idx_otp_email ON otp_verifications(email, channel);

    CREATE TABLE IF NOT EXISTS notification_preferences (
      citizen_id INTEGER PRIMARY KEY REFERENCES citizens(id) ON DELETE CASCADE,
      channel TEXT NOT NULL DEFAULT 'email' CHECK(channel IN ('email', 'sms', 'both')),
      remind_24h INTEGER NOT NULL DEFAULT 1,
      remind_12h INTEGER NOT NULL DEFAULT 0,
      remind_6h INTEGER NOT NULL DEFAULT 1,
      remind_3h INTEGER NOT NULL DEFAULT 0,
      remind_1h INTEGER NOT NULL DEFAULT 1,
      opt_out_non_essential INTEGER NOT NULL DEFAULT 0,
      updated_at TEXT DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS notifications (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      citizen_id INTEGER NULL REFERENCES citizens(id) ON DELETE SET NULL,
      token_id INTEGER NULL REFERENCES tokens(id) ON DELETE SET NULL,
      recipient_email TEXT NULL,
      recipient_mobile TEXT NULL,
      channel TEXT NOT NULL CHECK(channel IN ('email', 'sms')),
      notification_type TEXT NOT NULL,
      subject TEXT NOT NULL,
      body TEXT NOT NULL,
      delivery_status TEXT NOT NULL DEFAULT 'queued' CHECK(delivery_status IN ('queued', 'sent', 'demo_logged', 'failed')),
      dedupe_key TEXT NULL UNIQUE,
      sent_at TEXT NULL,
      created_at TEXT DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS civic_reports (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      report_code TEXT NOT NULL UNIQUE,
      citizen_id INTEGER NOT NULL REFERENCES citizens(id) ON DELETE CASCADE,
      category TEXT NOT NULL,
      title TEXT NOT NULL,
      description TEXT NOT NULL,
      latitude REAL NULL,
      longitude REAL NULL,
      location_address TEXT NOT NULL,
      contact_preference TEXT NOT NULL DEFAULT 'email' CHECK(contact_preference IN ('email', 'mobile', 'none')),
      reported_at TEXT NOT NULL,
      status TEXT NOT NULL DEFAULT 'submitted' CHECK(status IN ('submitted', 'under_review', 'verified', 'assigned', 'in_progress', 'resolved', 'rejected')),
      rejection_reason TEXT NULL,
      points_awarded INTEGER NOT NULL DEFAULT 0,
      verified_by_staff_id INTEGER NULL REFERENCES staff_users(id) ON DELETE SET NULL,
      created_at TEXT DEFAULT (datetime('now')),
      updated_at TEXT DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS civic_report_images (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      report_id INTEGER NOT NULL REFERENCES civic_reports(id) ON DELETE CASCADE,
      file_path TEXT NOT NULL,
      mime_type TEXT NOT NULL,
      file_size_bytes INTEGER NOT NULL,
      uploaded_at TEXT DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS reward_transactions (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      citizen_id INTEGER NOT NULL REFERENCES citizens(id) ON DELETE CASCADE,
      report_id INTEGER NULL REFERENCES civic_reports(id) ON DELETE SET NULL,
      points INTEGER NOT NULL,
      reason TEXT NOT NULL,
      awarded_by_staff_id INTEGER NULL REFERENCES staff_users(id) ON DELETE SET NULL,
      created_at TEXT DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS devices (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      device_uid TEXT NOT NULL UNIQUE,
      name TEXT NOT NULL,
      counter_id INTEGER NULL REFERENCES counters(id) ON DELETE SET NULL,
      api_key_hash TEXT NOT NULL,
      status TEXT NOT NULL DEFAULT 'offline' CHECK(status IN ('online', 'offline')),
      last_heartbeat_at TEXT NULL,
      last_token_announced TEXT NULL,
      firmware_version TEXT NOT NULL DEFAULT '1.2.0',
      created_at TEXT DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS audit_logs (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      actor_type TEXT NOT NULL CHECK(actor_type IN ('citizen', 'staff', 'system', 'iot')),
      actor_id INTEGER NULL,
      action TEXT NOT NULL,
      entity_type TEXT NOT NULL,
      entity_id TEXT NULL,
      details TEXT NULL,
      created_at TEXT DEFAULT (datetime('now'))
    );
    CREATE INDEX IF NOT EXISTS idx_audit_entity ON audit_logs(entity_type, entity_id);

    CREATE TABLE IF NOT EXISTS system_settings (
      setting_key TEXT PRIMARY KEY,
      setting_value TEXT NOT NULL,
      updated_at TEXT DEFAULT (datetime('now'))
    );
  `);
}

function seedDatabase(db: DatabaseSync): void {
  const deptCount = (db.prepare('SELECT COUNT(*) as c FROM departments').get() as { c: number }).c;
  if (deptCount > 0) {
    return;
  }

  db.exec('BEGIN;');
  try {
    const insertDept = db.prepare(
      'INSERT INTO departments (id, code, name_en, name_hi, name_kn, description_en) VALUES (?, ?, ?, ?, ?, ?)'
    );
    insertDept.run(1, 'REV', 'Revenue & Property Tax', 'राजस्व एवं संपत्ति कर', 'ಕಂದಾಯ ಮತ್ತು ಆಸ್ತಿ ತೆರಿಗೆ', 'Property tax assessment, SAS returns, khata extracts, and payment receipts.');
    insertDept.run(2, 'BND', 'Birth & Death Registration', 'जन्म एवं मृत्यु पंजीकरण', 'ಜನನ ಮತ್ತು ಮರಣ ನೋಂದಣಿ', 'Birth and death certificate issuance, corrections, and hospital record verification.');
    insertDept.run(3, 'GRV', 'Public Grievances Cell', 'जन शिकायत निवारण', 'ಸಾರ್ವಜನಿಕ ಕುಂದುಕೊರತೆ ವಿಭಾಗ', 'Citizen grievances, ward escalations, and public service accountability.');
    insertDept.run(4, 'WAT', 'Water Supply & Connections', 'पेयजल आपूर्ति सेवाएँ', 'ನೀರು ಸರಬರಾಜು ಸೇವೆಗಳು', 'New tap connections, meter testing, billing queries, and leakage redressal.');
    insertDept.run(5, 'TRD', 'Trade Licence & Sanitation', 'व्यापार लाइसेंस एवं स्वच्छता', 'ವ್ಯಾಪಾರ ಪರವಾನಗಿ ಮತ್ತು ನೈರ್ಮಲ್ಯ', 'Commercial trade licences, solid waste management, and sanitation clearances.');

    const insertService = db.prepare(
      'INSERT INTO services (id, department_id, code, name_en, name_hi, name_kn, description_en, description_hi, description_kn, estimated_duration_min, daily_capacity) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)'
    );
    insertService.run(1, 1, 'PROP_TAX', 'Property Tax Services', 'संपत्ति कर सेवाएँ', 'ಆಸ್ತಿ ತೆರಿಗೆ ಸೇವೆಗಳು', 'Assessment review, SAS challan verification, and tax clearance certificates.', 'मूल्यांकन समीक्षा, एसएएस चालान सत्यापन और कर चुकता प्रमाणपत्र।', 'ಮೌಲ್ಯಮಾಪನ ಪರಿಶೀಲನೆ, SAS ಚಲನ್ ಪರಿಶೀಲನೆ ಮತ್ತು ತೆರಿಗೆ ಪಾವತಿ ರಸೀದಿ.', 15, 120);
    insertService.run(2, 2, 'BIRTH_DEATH', 'Birth and Death Certificate Services', 'जन्म और मृत्यु प्रमाणपत्र सेवाएँ', 'ಜನನ ಮತ್ತು ಮರಣ ಪ್ರಮಾಣಪತ್ರ ಸೇವೆಗಳು', 'Certified birth/death extracts, name inclusion, and record corrections.', 'प्रमाणित जन्म/मृत्यु उद्धरण, नाम जोड़ना और अभिलेख सुधार।', 'ಪ್ರಮಾಣೀಕೃತ ಜನನ/ಮರಣ ಪ್ರಮಾಣಪತ್ರಗಳು, ಹೆಸರು ಸೇರ್ಪಡೆ ಮತ್ತು ತಿದ್ದುಪಡಿ.', 18, 90);
    insertService.run(3, 3, 'GRIEVANCE', 'Public Grievances', 'जन शिकायतें', 'ಸಾರ್ವಜನಿಕ ಕುಂದುಕೊರತೆಗಳು', 'In-person escalation and ward officer hearing for municipal civic complaints.', 'नगर निगम नागरिक शिकायतों के लिए व्यक्तिगत सुनवाई और वार्ड अधिकारी समीक्षा।', 'ನಾಗರಿಕ ದೂರುಗಳಿಗಾಗಿ ವಾರ್ಡ್ ಅಧಿಕಾರಿಗಳ ಸಮ್ಮುಖದಲ್ಲಿ ಪರಿಶೀಲನೆ.', 12, 80);
    insertService.run(4, 4, 'WATER_SUPPLY', 'Water Supply Services', 'जल आपूर्ति सेवाएँ', 'ನೀರು ಸರಬರಾಜು ಸೇವೆಗಳು', 'Domestic/commercial tap connection applications and meter billing resolution.', 'घरेलू/वाणिज्यिक नल कनेक्शन आवेदन और मीटर बिलिंग समाधान।', 'ಗೃಹ ಮತ್ತು ವಾಣಿಜ್ಯ ನಲ್ಲಿ ಸಂಪರ್ಕ ಅರ್ಜಿಗಳು ಹಾಗೂ ಮೀಟರ್ ಬಿಲ್ ಪರಿಹಾರ.', 15, 90);
    insertService.run(5, 5, 'TRADE_LIC', 'Trade Licence Services', 'व्यापार लाइसेंस सेवाएँ', 'ವ್ಯಾಪಾರ ಪರವಾನಗಿ ಸೇವೆಗಳು', 'New shop & establishment trade licence issuance and annual renewals.', 'नई दुकान एवं प्रतिष्ठान व्यापार लाइसेंस जारी करना और वार्षिक नवीनीकरण।', 'ಹೊಸ ವ್ಯಾಪಾರ ಪರವಾನಗಿ ವಿತರಣೆ ಮತ್ತು ವಾರ್ಷಿಕ ನವೀಕರಣ.', 20, 60);
    insertService.run(6, 5, 'SANITATION', 'Sanitation and Waste Management', 'स्वच्छता और अपशिष्ट प्रबंधन', 'ನೈರ್ಮಲ್ಯ ಮತ್ತು ತ್ಯಾಜ್ಯ ನಿರ್ವಹಣೆ', 'Bulk waste pickup permits, commercial sanitation clearance, and ward scheduling.', 'थोक कचरा उठाव अनुमति, वाणिज्यिक स्वच्छता और वार्ड शेड्यूलिंग।', 'ದೊಡ್ಡ ಪ್ರಮಾಣದ ತ್ಯಾಜ್ಯ ವಿಲೇವಾರಿ ಅನುಮತಿ ಮತ್ತು ನೈರ್ಮಲ್ಯ ಸೇವೆಗಳು.', 12, 80);

    const insertDoc = db.prepare(
      'INSERT INTO service_documents (service_id, doc_en, doc_hi, doc_kn, is_mandatory, sort_order) VALUES (?, ?, ?, ?, ?, ?)'
    );
    insertDoc.run(1, 'Previous property tax receipt, if applicable', 'पिछली संपत्ति कर रसीद, यदि लागू हो', 'ಹಿಂದಿನ ಆಸ್ತಿ ತೆರಿಗೆ ರಸೀದಿ, ಅನ್ವಯವಾಗಿದ್ದರೆ', 0, 1);
    insertDoc.run(1, 'Property identification / PID or Khata number details', 'संपत्ति पहचान / पीआईडी या खाता विवरण', 'ಆಸ್ತಿ ಗುರುತಿನ ಸಂಖ್ಯೆ / PID ಅಥವಾ ಖಾತಾ ವಿವರಗಳು', 1, 2);
    insertDoc.run(1, 'Supporting ownership or sale deed copy, if required', 'स्वामित्व या विक्रय विलेख की प्रति, यदि आवश्यक हो', 'ಮಾಲೀಕತ್ವದ ದಾಖಲೆ ಪ್ರತಿ, ಅಗತ್ಯವಿದ್ದರೆ', 0, 3);
    insertDoc.run(2, 'Applicable hospital discharge / birth or death summary record', 'अस्पताल जन्म या मृत्यु विवरण अभिलेख', 'ಆಸ್ಪತ್ರೆಯ ಜನನ ಅಥವಾ ಮರಣ ವರದಿ ದಾಖಲೆ', 1, 1);
    insertDoc.run(2, 'Parent / informant identification and address details', 'माता-पिता / आवेदक पहचान और पता विवरण', 'ಪೋಷಕರು / ಅರ್ಜಿದಾರರ ಗುರುತು ಮತ್ತು ವಿಳಾಸದ ವಿವರಗಳು', 1, 2);
    insertDoc.run(2, 'Affidavit or supporting declaration for delayed registration, if applicable', 'विलंबित पंजीकरण हेतु घोषणा पत्र, यदि लागू हो', 'ವಿಳಂಬ ನೋಂದಣಿಗಾಗಿ ಘೋಷಣಾ ಪತ್ರ, ಅನ್ವಯವಾಗಿದ್ದರೆ', 0, 3);
    insertDoc.run(3, 'Written grievance summary or CivicQueue report reference number', 'लिखित शिकायत सारांश या सिविकक्यू संदर्भ संख्या', 'ಲಿಖಿತ ದೂರು ವಿವರ ಅಥವಾ CivicQueue ಉಲ್ಲೇಖ ಸಂಖ್ಯೆ', 1, 1);
    insertDoc.run(3, 'Supporting site photographs or earlier correspondence, if available', 'सहायक स्थल फोटो या पूर्व पत्राचार, यदि उपलब्ध हो', 'ಸ್ಥಳದ ಛಾಯಾಚಿತ್ರಗಳು ಅಥವಾ ಹಿಂದಿನ ಪತ್ರವ್ಯವಹಾರ, ಲಭ್ಯವಿದ್ದರೆ', 0, 2);
    insertDoc.run(4, 'Water meter / consumer connection ID and latest bill copy', 'जल मीटर / उपभोक्ता आईडी और नवीनतम बिल प्रति', 'ನೀರಿನ ಮೀಟರ್ / ಗ್ರಾಹಕ ಸಂಖ್ಯೆ ಮತ್ತು ಇತ್ತೀಚಿನ ಬಿಲ್ ಪ್ರತಿ', 1, 1);
    insertDoc.run(4, 'Premises address proof and tax paid receipt for new connection', 'नए कनेक्शन हेतु परिसर पता प्रमाण और कर रसीद', 'ಹೊಸ ಸಂಪರ್ಕಕ್ಕಾಗಿ ವಿಳಾಸ ಪುರಾವೆ ಮತ್ತು ತೆರಿಗೆ ರಸೀದಿ', 1, 2);
    insertDoc.run(5, 'Rental agreement or premises ownership document', 'किराया अनुबंध या परिसर स्वामित्व दस्तावेज', 'ಬಾಡಿಗೆ ಒಪ್ಪಂದ ಅಥವಾ ಆಸ್ತಿ ಮಾಲೀಕತ್ವದ ದಾಖಲೆ', 1, 1);
    insertDoc.run(5, 'Existing trade licence copy (for renewals) and NOC if applicable', 'मौजूदा व्यापार लाइसेंस प्रति (नवीनीकरण हेतु) एवं एनओसी', 'ಹಿಂದಿನ ವ್ಯಾಪಾರ ಪರವಾನಗಿ ಪ್ರತಿ (ನವೀಕರಣಕ್ಕೆ) ಮತ್ತು NOC', 0, 2);
    insertDoc.run(6, 'Ward / street location details and establishment name', 'वार्ड / गली स्थान विवरण और प्रतिष्ठान का नाम', 'ವಾರ್ಡ್ / ಬೀದಿ ವಿಳಾಸ ಮತ್ತು ಸಂಸ್ಥೆಯ ಹೆಸರು', 1, 1);
    insertDoc.run(6, 'Bulk generator / event waste schedule request letter, if applicable', 'थोक अपशिष्ट / कार्यक्रम स्वच्छता अनुरोध पत्र, यदि लागू हो', 'ಬೃಹತ್ ತ್ಯಾಜ್ಯ ವಿಲೇವಾರಿ ಮನವಿ ಪತ್ರ, ಅನ್ವಯವಾಗಿದ್ದರೆ', 0, 2);

    const insertCounter = db.prepare(
      'INSERT INTO counters (id, department_id, counter_number, label, status, supports_priority) VALUES (?, ?, ?, ?, ?, ?)'
    );
    insertCounter.run(1, 1, '01', 'Counter 1 - Revenue Desk A', 'active', 1);
    insertCounter.run(2, 1, '02', 'Counter 2 - Revenue Desk B', 'active', 1);
    insertCounter.run(3, 2, '03', 'Counter 3 - Birth & Death A', 'active', 1);
    insertCounter.run(4, 2, '04', 'Counter 4 - Birth & Death B', 'active', 1);
    insertCounter.run(5, 3, '05', 'Counter 5 - Grievance Cell', 'active', 1);
    insertCounter.run(6, 4, '06', 'Counter 6 - Water & Billing', 'active', 1);
    insertCounter.run(7, 5, '07', 'Counter 7 - Trade & Sanitation', 'active', 1);

    const insertAssign = db.prepare(
      'INSERT INTO counter_assignments (counter_id, service_id) VALUES (?, ?)'
    );
    insertAssign.run(1, 1);
    insertAssign.run(2, 1);
    insertAssign.run(3, 2);
    insertAssign.run(4, 2);
    insertAssign.run(5, 3);
    insertAssign.run(6, 4);
    insertAssign.run(7, 5);
    insertAssign.run(7, 6);

    const insertSched = db.prepare(
      'INSERT INTO office_schedules (day_of_week, is_holiday, open_time, close_time, slot_interval_min, max_tokens_per_slot) VALUES (?, ?, ?, ?, ?, ?)'
    );
    for (let d = 1; d <= 5; d += 1) {
      insertSched.run(d, 0, '10:00:00', '17:30:00', 30, 12);
    }
    insertSched.run(6, 0, '10:00:00', '14:00:00', 30, 10);
    insertSched.run(0, 1, '00:00:00', '00:00:00', 30, 0);

    // Seed system settings
    const insertSetting = db.prepare(
      'INSERT INTO system_settings (setting_key, setting_value) VALUES (?, ?)'
    );
    insertSetting.run('senior_min_age', '60');
    insertSetting.run('max_consecutive_priority', '2');
    insertSetting.run('max_general_wait_min', '45');
    insertSetting.run('consecutive_priority_count', '0');
    insertSetting.run('allow_points_priority_conversion', 'false');

    // Seed sample verified citizens so live queue and civic reports showcase realistic state immediately
    const demoCitizenHash = bcrypt.hashSync('CitizenDemo1', 10);
    const insertCitizen = db.prepare(
      'INSERT INTO citizens (id, first_name, last_name, age, mobile, email, password_hash, preferred_language, email_verified, mobile_verified, is_active, reward_points) VALUES (?, ?, ?, ?, ?, ?, ?, ?, 1, 1, 1, ?)'
    );
    insertCitizen.run(1, 'Ananya', 'Rao', 34, '+919845011223', 'ananya.rao@davangere.example', demoCitizenHash, 'en', 50);
    insertCitizen.run(2, 'Basavaraj', 'Patil', 67, '+919845099887', 'basavaraj.patil@davangere.example', demoCitizenHash, 'kn', 25);

    const insertPref = db.prepare(
      'INSERT INTO notification_preferences (citizen_id, channel, remind_24h, remind_12h, remind_6h, remind_3h, remind_1h) VALUES (?, ?, 1, 0, 1, 0, 1)'
    );
    insertPref.run(1, 'email');
    insertPref.run(2, 'both');

    const today = new Date().toISOString().slice(0, 10);
    const insertToken = db.prepare(
      'INSERT INTO tokens (id, token_number, citizen_id, department_id, service_id, counter_id, appointment_date, slot_label, daily_sequence, status, priority_category, priority_verified, documents_acknowledged, estimated_wait_min, called_at, serving_started_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1, ?, ?, ?)'
    );
    insertToken.run(1, 'DCC-REV-001', 1, 1, 1, 1, today, '10:30 - 11:00', 1, 'serving', 'general', 0, 0, new Date().toISOString(), new Date().toISOString());
    insertToken.run(2, 'DCC-REV-002', 2, 1, 1, 2, today, '11:00 - 11:30', 2, 'priority_verified', 'senior_citizen', 1, 15, null, null);
    insertToken.run(3, 'DCC-BND-001', 1, 2, 2, 3, today, '11:30 - 12:00', 1, 'waiting', 'general', 0, 18, null, null);

    // Seed sample civic issue reports
    const insertReport = db.prepare(
      'INSERT INTO civic_reports (id, report_code, citizen_id, category, title, description, latitude, longitude, location_address, contact_preference, reported_at, status, points_awarded) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)'
    );
    insertReport.run(1, 'CR-DCC-001', 1, 'Damaged roads', 'Pothole cluster near Railway Station Underpass', 'Multiple deep potholes causing two-wheeler congestion near Old PB Road junction.', 14.4644, 75.9218, 'Old PB Road, near Railway Station, Davangere 577002', 'email', new Date().toISOString(), 'verified', 25);
    insertReport.run(2, 'CR-DCC-002', 2, 'Streetlight failures', 'Non-functional LED pole at Jayadeva Circle', 'Streetlight pole #14 has been unlit for three consecutive nights.', 14.4662, 75.9201, 'Jayadeva Circle, PJ Extension, Davangere', 'mobile', new Date().toISOString(), 'under_review', 0);

    const insertReward = db.prepare(
      'INSERT INTO reward_transactions (citizen_id, report_id, points, reason) VALUES (?, ?, ?, ?)'
    );
    insertReward.run(1, 1, 50, 'Verified civic issue reports (Road safety & sanitation)');
    insertReward.run(2, null, 25, 'Verified drainage blockage report');

    // Seed ESP32 IoT devices (key hash of default demo provisioning secret)
    const configuredDeviceSecret = process.env.IOT_DEVICE_SECRET;
    if (process.env.NODE_ENV === 'production' && !configuredDeviceSecret) {
      throw new Error('IOT_DEVICE_SECRET must be configured in production.');
    }
    const defaultDeviceSecret = configuredDeviceSecret || 'civicqueue-esp32-dev-key';
    const deviceKeyHash = crypto.createHash('sha256').update(defaultDeviceSecret).digest('hex');
    const insertDevice = db.prepare(
      'INSERT INTO devices (device_uid, name, counter_id, api_key_hash, status, last_heartbeat_at, last_token_announced, firmware_version) VALUES (?, ?, ?, ?, ?, ?, ?, ?)'
    );
    insertDevice.run('ESP32-MAIN-HALL', 'Main Citizen Hall OLED + Speaker', 1, deviceKeyHash, 'online', new Date().toISOString(), 'DCC-REV-001', '1.2.4');
    insertDevice.run('ESP32-BND-WING', 'Birth & Death Wing OLED Display', 3, deviceKeyHash, 'online', new Date().toISOString(), null, '1.2.4');

    db.exec('COMMIT;');
  } catch (err) {
    db.exec('ROLLBACK;');
    throw err;
  }
}

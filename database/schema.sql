-- CivicQueue — Davangere City Corporation
-- Normalized MySQL 8.0+ Relational Schema (20 Tables)

CREATE DATABASE IF NOT EXISTS civicqueue_davangere
  CHARACTER SET utf8mb4
  COLLATE utf8mb4_unicode_ci;

USE civicqueue_davangere;

-- 1. citizens
CREATE TABLE IF NOT EXISTS citizens (
  id INT AUTO_INCREMENT PRIMARY KEY,
  first_name VARCHAR(80) NOT NULL,
  last_name VARCHAR(80) NOT NULL,
  age INT NOT NULL,
  mobile VARCHAR(15) NOT NULL,
  email VARCHAR(160) NOT NULL UNIQUE,
  password_hash VARCHAR(255) NOT NULL,
  preferred_language ENUM('en', 'hi', 'kn') NOT NULL DEFAULT 'en',
  email_verified TINYINT(1) NOT NULL DEFAULT 0,
  mobile_verified TINYINT(1) NOT NULL DEFAULT 0,
  is_active TINYINT(1) NOT NULL DEFAULT 0,
  reward_points INT NOT NULL DEFAULT 0,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  INDEX idx_citizens_mobile (mobile)
);

-- 2. departments
CREATE TABLE IF NOT EXISTS departments (
  id INT AUTO_INCREMENT PRIMARY KEY,
  code VARCHAR(16) NOT NULL UNIQUE,
  name_en VARCHAR(120) NOT NULL,
  name_hi VARCHAR(160) NOT NULL,
  name_kn VARCHAR(160) NOT NULL,
  description_en TEXT,
  is_active TINYINT(1) NOT NULL DEFAULT 1,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);

-- 3. staff_users
CREATE TABLE IF NOT EXISTS staff_users (
  id INT AUTO_INCREMENT PRIMARY KEY,
  full_name VARCHAR(120) NOT NULL,
  email VARCHAR(160) NOT NULL UNIQUE,
  password_hash VARCHAR(255) NOT NULL,
  role ENUM('super_admin', 'department_admin', 'counter_operator', 'supervisor') NOT NULL,
  department_id INT NULL,
  is_active TINYINT(1) NOT NULL DEFAULT 1,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  CONSTRAINT fk_staff_department FOREIGN KEY (department_id) REFERENCES departments(id) ON DELETE SET NULL
);

-- 4. services
CREATE TABLE IF NOT EXISTS services (
  id INT AUTO_INCREMENT PRIMARY KEY,
  department_id INT NOT NULL,
  code VARCHAR(24) NOT NULL UNIQUE,
  name_en VARCHAR(140) NOT NULL,
  name_hi VARCHAR(180) NOT NULL,
  name_kn VARCHAR(180) NOT NULL,
  description_en TEXT NOT NULL,
  description_hi TEXT NOT NULL,
  description_kn TEXT NOT NULL,
  estimated_duration_min INT NOT NULL DEFAULT 15,
  daily_capacity INT NOT NULL DEFAULT 120,
  is_active TINYINT(1) NOT NULL DEFAULT 1,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT fk_services_department FOREIGN KEY (department_id) REFERENCES departments(id) ON DELETE CASCADE
);

-- 5. service_documents
CREATE TABLE IF NOT EXISTS service_documents (
  id INT AUTO_INCREMENT PRIMARY KEY,
  service_id INT NOT NULL,
  doc_en VARCHAR(220) NOT NULL,
  doc_hi VARCHAR(260) NOT NULL,
  doc_kn VARCHAR(260) NOT NULL,
  is_mandatory TINYINT(1) NOT NULL DEFAULT 1,
  sort_order INT NOT NULL DEFAULT 1,
  CONSTRAINT fk_docs_service FOREIGN KEY (service_id) REFERENCES services(id) ON DELETE CASCADE
);

-- 6. counters
CREATE TABLE IF NOT EXISTS counters (
  id INT AUTO_INCREMENT PRIMARY KEY,
  department_id INT NOT NULL,
  counter_number VARCHAR(16) NOT NULL,
  label VARCHAR(80) NOT NULL,
  status ENUM('active', 'paused', 'inactive') NOT NULL DEFAULT 'active',
  supports_priority TINYINT(1) NOT NULL DEFAULT 1,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  UNIQUE KEY uq_counter_num (counter_number),
  CONSTRAINT fk_counters_department FOREIGN KEY (department_id) REFERENCES departments(id) ON DELETE CASCADE
);

-- 7. counter_assignments
CREATE TABLE IF NOT EXISTS counter_assignments (
  id INT AUTO_INCREMENT PRIMARY KEY,
  counter_id INT NOT NULL,
  service_id INT NOT NULL,
  staff_user_id INT NULL,
  assigned_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  UNIQUE KEY uq_counter_service (counter_id, service_id),
  CONSTRAINT fk_ca_counter FOREIGN KEY (counter_id) REFERENCES counters(id) ON DELETE CASCADE,
  CONSTRAINT fk_ca_service FOREIGN KEY (service_id) REFERENCES services(id) ON DELETE CASCADE,
  CONSTRAINT fk_ca_staff FOREIGN KEY (staff_user_id) REFERENCES staff_users(id) ON DELETE SET NULL
);

-- 8. office_schedules
CREATE TABLE IF NOT EXISTS office_schedules (
  id INT AUTO_INCREMENT PRIMARY KEY,
  schedule_date DATE NULL,
  day_of_week TINYINT NULL,
  is_holiday TINYINT(1) NOT NULL DEFAULT 0,
  holiday_reason VARCHAR(160) NULL,
  open_time TIME NOT NULL DEFAULT '10:00:00',
  close_time TIME NOT NULL DEFAULT '17:30:00',
  slot_interval_min INT NOT NULL DEFAULT 30,
  max_tokens_per_slot INT NOT NULL DEFAULT 12
);

-- 9. appointments
CREATE TABLE IF NOT EXISTS appointments (
  id INT AUTO_INCREMENT PRIMARY KEY,
  citizen_id INT NOT NULL,
  service_id INT NOT NULL,
  appointment_date DATE NOT NULL,
  slot_label VARCHAR(40) NOT NULL,
  status ENUM('confirmed', 'cancelled', 'completed') NOT NULL DEFAULT 'confirmed',
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT fk_appt_citizen FOREIGN KEY (citizen_id) REFERENCES citizens(id) ON DELETE CASCADE,
  CONSTRAINT fk_appt_service FOREIGN KEY (service_id) REFERENCES services(id) ON DELETE CASCADE,
  INDEX idx_appt_date (appointment_date, service_id)
);

-- 10. tokens
CREATE TABLE IF NOT EXISTS tokens (
  id INT AUTO_INCREMENT PRIMARY KEY,
  token_number VARCHAR(32) NOT NULL UNIQUE,
  citizen_id INT NOT NULL,
  department_id INT NOT NULL,
  service_id INT NOT NULL,
  counter_id INT NULL,
  appointment_id INT NULL,
  appointment_date DATE NOT NULL,
  slot_label VARCHAR(40) NOT NULL,
  daily_sequence INT NOT NULL,
  status ENUM('booked', 'waiting', 'priority_verified', 'called', 'serving', 'completed', 'skipped', 'cancelled') NOT NULL DEFAULT 'waiting',
  priority_category ENUM('general', 'senior_citizen', 'differently_abled', 'emergency') NOT NULL DEFAULT 'general',
  priority_verified TINYINT(1) NOT NULL DEFAULT 0,
  documents_acknowledged TINYINT(1) NOT NULL DEFAULT 1,
  estimated_wait_min INT NOT NULL DEFAULT 15,
  called_at DATETIME NULL,
  serving_started_at DATETIME NULL,
  completed_at DATETIME NULL,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  CONSTRAINT fk_tokens_citizen FOREIGN KEY (citizen_id) REFERENCES citizens(id) ON DELETE CASCADE,
  CONSTRAINT fk_tokens_dept FOREIGN KEY (department_id) REFERENCES departments(id),
  CONSTRAINT fk_tokens_service FOREIGN KEY (service_id) REFERENCES services(id),
  CONSTRAINT fk_tokens_counter FOREIGN KEY (counter_id) REFERENCES counters(id) ON DELETE SET NULL,
  CONSTRAINT fk_tokens_appt FOREIGN KEY (appointment_id) REFERENCES appointments(id) ON DELETE SET NULL,
  INDEX idx_tokens_queue (appointment_date, department_id, status),
  UNIQUE KEY uq_citizen_active_slot (citizen_id, service_id, appointment_date, slot_label)
);

-- 11. queue_events
CREATE TABLE IF NOT EXISTS queue_events (
  id INT AUTO_INCREMENT PRIMARY KEY,
  token_id INT NOT NULL,
  event_type VARCHAR(48) NOT NULL,
  from_counter_id INT NULL,
  to_counter_id INT NULL,
  actor_staff_id INT NULL,
  notes TEXT NULL,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT fk_qe_token FOREIGN KEY (token_id) REFERENCES tokens(id) ON DELETE CASCADE,
  CONSTRAINT fk_qe_staff FOREIGN KEY (actor_staff_id) REFERENCES staff_users(id) ON DELETE SET NULL
);

-- 12. priority_requests
CREATE TABLE IF NOT EXISTS priority_requests (
  id INT AUTO_INCREMENT PRIMARY KEY,
  token_id INT NOT NULL,
  citizen_id INT NOT NULL,
  category ENUM('senior_citizen', 'differently_abled', 'emergency') NOT NULL,
  reason TEXT NULL,
  status ENUM('pending', 'approved', 'rejected') NOT NULL DEFAULT 'pending',
  reviewed_by_staff_id INT NULL,
  review_notes TEXT NULL,
  reviewed_at DATETIME NULL,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT fk_pr_token FOREIGN KEY (token_id) REFERENCES tokens(id) ON DELETE CASCADE,
  CONSTRAINT fk_pr_citizen FOREIGN KEY (citizen_id) REFERENCES citizens(id) ON DELETE CASCADE,
  CONSTRAINT fk_pr_staff FOREIGN KEY (reviewed_by_staff_id) REFERENCES staff_users(id) ON DELETE SET NULL
);

-- 13. otp_verifications
CREATE TABLE IF NOT EXISTS otp_verifications (
  id INT AUTO_INCREMENT PRIMARY KEY,
  email VARCHAR(160) NOT NULL,
  channel ENUM('email', 'sms', 'password_reset') NOT NULL DEFAULT 'email',
  otp_hash VARCHAR(128) NOT NULL,
  attempts INT NOT NULL DEFAULT 0,
  max_attempts INT NOT NULL DEFAULT 5,
  expires_at DATETIME NOT NULL,
  last_sent_at DATETIME NOT NULL,
  consumed TINYINT(1) NOT NULL DEFAULT 0,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  INDEX idx_otp_email (email, channel)
);

-- 14. notification_preferences
CREATE TABLE IF NOT EXISTS notification_preferences (
  citizen_id INT PRIMARY KEY,
  channel ENUM('email', 'sms', 'both') NOT NULL DEFAULT 'email',
  remind_24h TINYINT(1) NOT NULL DEFAULT 1,
  remind_12h TINYINT(1) NOT NULL DEFAULT 0,
  remind_6h TINYINT(1) NOT NULL DEFAULT 1,
  remind_3h TINYINT(1) NOT NULL DEFAULT 0,
  remind_1h TINYINT(1) NOT NULL DEFAULT 1,
  opt_out_non_essential TINYINT(1) NOT NULL DEFAULT 0,
  updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  CONSTRAINT fk_np_citizen FOREIGN KEY (citizen_id) REFERENCES citizens(id) ON DELETE CASCADE
);

-- 15. notifications
CREATE TABLE IF NOT EXISTS notifications (
  id INT AUTO_INCREMENT PRIMARY KEY,
  citizen_id INT NULL,
  token_id INT NULL,
  recipient_email VARCHAR(160) NULL,
  recipient_mobile VARCHAR(20) NULL,
  channel ENUM('email', 'sms') NOT NULL,
  notification_type VARCHAR(64) NOT NULL,
  subject VARCHAR(200) NOT NULL,
  body TEXT NOT NULL,
  delivery_status ENUM('queued', 'sent', 'demo_logged', 'failed') NOT NULL DEFAULT 'queued',
  dedupe_key VARCHAR(160) NULL UNIQUE,
  sent_at DATETIME NULL,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT fk_notif_citizen FOREIGN KEY (citizen_id) REFERENCES citizens(id) ON DELETE SET NULL,
  CONSTRAINT fk_notif_token FOREIGN KEY (token_id) REFERENCES tokens(id) ON DELETE SET NULL
);

-- 16. civic_reports
CREATE TABLE IF NOT EXISTS civic_reports (
  id INT AUTO_INCREMENT PRIMARY KEY,
  report_code VARCHAR(32) NOT NULL UNIQUE,
  citizen_id INT NOT NULL,
  category VARCHAR(80) NOT NULL,
  title VARCHAR(180) NOT NULL,
  description TEXT NOT NULL,
  latitude DECIMAL(10, 7) NULL,
  longitude DECIMAL(10, 7) NULL,
  location_address VARCHAR(255) NOT NULL,
  contact_preference ENUM('email', 'mobile', 'none') NOT NULL DEFAULT 'email',
  reported_at DATETIME NOT NULL,
  status ENUM('submitted', 'under_review', 'verified', 'assigned', 'in_progress', 'resolved', 'rejected') NOT NULL DEFAULT 'submitted',
  rejection_reason TEXT NULL,
  points_awarded INT NOT NULL DEFAULT 0,
  verified_by_staff_id INT NULL,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  CONSTRAINT fk_cr_citizen FOREIGN KEY (citizen_id) REFERENCES citizens(id) ON DELETE CASCADE,
  CONSTRAINT fk_cr_staff FOREIGN KEY (verified_by_staff_id) REFERENCES staff_users(id) ON DELETE SET NULL
);

-- 17. civic_report_images
CREATE TABLE IF NOT EXISTS civic_report_images (
  id INT AUTO_INCREMENT PRIMARY KEY,
  report_id INT NOT NULL,
  file_path VARCHAR(255) NOT NULL,
  mime_type VARCHAR(64) NOT NULL,
  file_size_bytes INT NOT NULL,
  uploaded_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT fk_cri_report FOREIGN KEY (report_id) REFERENCES civic_reports(id) ON DELETE CASCADE
);

-- 18. reward_transactions
CREATE TABLE IF NOT EXISTS reward_transactions (
  id INT AUTO_INCREMENT PRIMARY KEY,
  citizen_id INT NOT NULL,
  report_id INT NULL,
  points INT NOT NULL,
  reason VARCHAR(200) NOT NULL,
  awarded_by_staff_id INT NULL,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT fk_rt_citizen FOREIGN KEY (citizen_id) REFERENCES citizens(id) ON DELETE CASCADE,
  CONSTRAINT fk_rt_report FOREIGN KEY (report_id) REFERENCES civic_reports(id) ON DELETE SET NULL,
  CONSTRAINT fk_rt_staff FOREIGN KEY (awarded_by_staff_id) REFERENCES staff_users(id) ON DELETE SET NULL
);

-- 19. devices
CREATE TABLE IF NOT EXISTS devices (
  id INT AUTO_INCREMENT PRIMARY KEY,
  device_uid VARCHAR(64) NOT NULL UNIQUE,
  name VARCHAR(120) NOT NULL,
  counter_id INT NULL,
  api_key_hash VARCHAR(128) NOT NULL,
  status ENUM('online', 'offline') NOT NULL DEFAULT 'offline',
  last_heartbeat_at DATETIME NULL,
  last_token_announced VARCHAR(32) NULL,
  firmware_version VARCHAR(32) NOT NULL DEFAULT '1.0.0',
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT fk_dev_counter FOREIGN KEY (counter_id) REFERENCES counters(id) ON DELETE SET NULL
);

-- 20. audit_logs
CREATE TABLE IF NOT EXISTS audit_logs (
  id INT AUTO_INCREMENT PRIMARY KEY,
  actor_type ENUM('citizen', 'staff', 'system', 'iot') NOT NULL,
  actor_id INT NULL,
  action VARCHAR(100) NOT NULL,
  entity_type VARCHAR(64) NOT NULL,
  entity_id VARCHAR(64) NULL,
  details TEXT NULL,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  INDEX idx_audit_entity (entity_type, entity_id)
);

export type LanguageCode = 'en' | 'hi' | 'kn';

export type AppView =
  | 'landing'
  | 'live-queue'
  | 'register'
  | 'verify-otp'
  | 'login'
  | 'forgot-password'
  | 'admin-login'
  | 'staff-login'
  | 'citizen-dashboard'
  | 'admin-dashboard';

export interface CitizenUser {
  actorType: 'citizen';
  id: number;
  first_name: string;
  last_name: string;
  age: number;
  mobile: string;
  email: string;
  preferred_language: LanguageCode;
  email_verified: number;
  reward_points: number;
}

export interface StaffUser {
  actorType: 'staff';
  id: number;
  full_name: string;
  email: string;
  role: 'super_admin' | 'department_admin' | 'counter_operator' | 'supervisor';
  department_id: number | null;
  department_name?: string | null;
}

export type AuthUser = CitizenUser | StaffUser | null;

export interface ServiceDocument {
  id: number;
  service_id: number;
  doc_en: string;
  doc_hi: string;
  doc_kn: string;
  is_mandatory: number;
  sort_order: number;
}

export interface MunicipalService {
  id: number;
  department_id: number;
  code: string;
  name_en: string;
  name_hi: string;
  name_kn: string;
  description_en: string;
  description_hi: string;
  description_kn: string;
  estimated_duration_min: number;
  daily_capacity: number;
  dept_code: string;
  dept_name_en: string;
  dept_name_hi: string;
  dept_name_kn: string;
  documents: ServiceDocument[];
}

export interface QueueCounter {
  id: number;
  department_id: number;
  counter_number: string;
  label: string;
  status: 'active' | 'paused' | 'inactive';
  supports_priority: number;
  dept_code: string;
  dept_name_en: string;
  dept_name_hi: string;
  dept_name_kn: string;
}

export interface QueueToken {
  id: number;
  token_number: string;
  citizen_id: number;
  department_id: number;
  service_id: number;
  counter_id: number | null;
  appointment_date: string;
  slot_label: string;
  daily_sequence: number;
  status:
    | 'booked'
    | 'waiting'
    | 'priority_verified'
    | 'called'
    | 'serving'
    | 'completed'
    | 'skipped'
    | 'cancelled';
  priority_category: 'general' | 'senior_citizen' | 'differently_abled' | 'emergency';
  priority_verified: number;
  estimated_wait_min: number;
  ahead_count?: number;
  dept_code: string;
  dept_name_en: string;
  dept_name_hi?: string;
  dept_name_kn?: string;
  service_name_en: string;
  service_name_hi?: string;
  service_name_kn?: string;
  counter_number: string | null;
  counter_label: string | null;
  first_name?: string;
  last_name?: string;
  mobile?: string;
  called_at?: string | null;
  created_at: string;
}

export interface OledDisplayPayload {
  line1: string;
  line2: string;
  line3: string;
  line4: string;
  tokenNumber: string | null;
  counterNumber: string | null;
  announcementText?: string;
  timestamp?: string;
  recalled?: boolean;
}

export interface PublicQueueSnapshot {
  date: string;
  counters: QueueCounter[];
  nowServing: QueueToken[];
  waiting: QueueToken[];
  oledPayload: OledDisplayPayload | null;
  policy: {
    seniorMinAge: number;
    maxConsecutivePriorityCalls: number;
    maxGeneralWaitGuardMin: number;
  };
  stats: {
    totalServing: number;
    totalWaiting: number;
    priorityWaiting: number;
  };
}

export interface CivicReport {
  id: number;
  report_code: string;
  citizen_id: number;
  category: string;
  title: string;
  description: string;
  latitude: number | null;
  longitude: number | null;
  location_address: string;
  contact_preference: string;
  reported_at: string;
  status: string;
  rejection_reason: string | null;
  points_awarded: number;
  first_name?: string;
  last_name?: string;
  images: Array<{
    id: number;
    file_path: string;
    mime_type: string;
    file_size_bytes: number;
  }>;
}

import { pgEnum } from 'drizzle-orm/pg-core';

// ── Identity ──────────────────────────────────────────────────────────────
export const userRole = pgEnum('user_role', ['patient', 'doctor', 'hospital_staff', 'pharmacist', 'admin']);
export const accountStatus = pgEnum('account_status', ['pending_verification', 'active', 'suspended', 'deactivated']);
export const otpPurpose = pgEnum('otp_purpose', ['email_verification', 'phone_verification', 'login', 'password_reset']);

// ── Patient profile ───────────────────────────────────────────────────────
export const gender = pgEnum('gender', ['male', 'female']);
export const bloodType = pgEnum('blood_type', ['A+', 'A-', 'B+', 'B-', 'AB+', 'AB-', 'O+', 'O-', 'unknown']);
export const allergySeverity = pgEnum('allergy_severity', ['mild', 'moderate', 'severe', 'life_threatening']);

// ── Clinical ──────────────────────────────────────────────────────────────
export const encounterType = pgEnum('encounter_type', ['outpatient', 'inpatient', 'emergency', 'telemedicine', 'follow_up']);
export const diagnosisStatus = pgEnum('diagnosis_status', ['provisional', 'confirmed', 'resolved', 'ruled_out']);
export const labReportStatus = pgEnum('lab_report_status', ['ordered', 'in_progress', 'completed', 'cancelled']);
export const labResultFlag = pgEnum('lab_result_flag', ['normal', 'low', 'high', 'critical_low', 'critical_high', 'abnormal']);

// ── Prescriptions and safety checks ──────────────────────────────────────
export const prescriptionStatus = pgEnum('prescription_status', [
  'issued',
  'partially_dispensed',
  'dispensed',
  'cancelled',
  'expired',
]);
export const interactionSeverity = pgEnum('interaction_severity', ['none', 'minor', 'moderate', 'major', 'contraindicated']);
/** Result of a prescription safety check. `unavailable` is kept for older rows; the rule-based check always runs. */
export const checkStatus = pgEnum('check_status', ['ok', 'warnings', 'unavailable']);

// ── Access control ────────────────────────────────────────────────────────
export const consentGranteeType = pgEnum('consent_grantee_type', ['doctor', 'hospital', 'pharmacy']);
export const consentStatus = pgEnum('consent_status', ['active', 'revoked', 'expired']);
/** Parts of a patient's record a consent can cover. */
export const recordCategory = pgEnum('record_category', [
  'demographics',
  'encounters',
  'diagnoses',
  'prescriptions',
  'labs',
  'allergies',
  'chronic_conditions',
  'documents',
]);

// ── Engagement ────────────────────────────────────────────────────────────
export const appointmentStatus = pgEnum('appointment_status', ['requested', 'confirmed', 'completed', 'cancelled', 'no_show']);
export const notificationType = pgEnum('notification_type', [
  'prescription',
  'lab_result',
  'appointment',
  'reminder',
  'consent',
  'security',
  'system',
]);

// ── Audit ─────────────────────────────────────────────────────────────────
export const auditAction = pgEnum('audit_action', [
  'create',
  'read',
  'update',
  'delete',
  'login',
  'login_failed',
  'logout',
  'session_revoked',
  'consent_granted',
  'consent_revoked',
  'consent_changed',
  'break_glass',
  'emergency_access',
  'dispense',
  'interaction_override',
  'export',
]);

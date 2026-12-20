import { Building2, CalendarClock, ClipboardPlus, FlaskConical, History, IdCard, Pill, ScanLine, ScrollText, Share2, ShieldAlert, Siren, Users, UserPlus, type LucideIcon } from 'lucide-react';
import type { en } from '../i18n/en';

export type Role = 'patient' | 'doctor' | 'pharmacist' | 'hospital_staff' | 'admin';

export interface NavItem {
  to: string;
  label: `nav.${keyof typeof en.nav}`;
  icon: LucideIcon;
  /** Match the path exactly (for a section's root page). */
  end?: boolean;
  /** Other pages that belong to this section (its sub-pages), so the item stays marked on them. */
  also?: string[];
}

/** A section's own pages, shown as links under its heading (SectionNav). */
export const PATIENT_SHARING_PAGES = [
  { to: '/patient/sharing', label: 'nav.sharedWith' },
  { to: '/patient/emergency-card', label: 'nav.emergencyCard' },
  { to: '/patient/access-log', label: 'nav.accessLog' },
] as const;

/**
 * Each role's sections. At most four, so they fit a phone's bottom bar at 390px without
 * shrinking the labels. Notifications are a utility, not a section: a bell in the top bar.
 */
export const NAVIGATION: Record<Role, NavItem[]> = {
  patient: [
    { to: '/patient', label: 'nav.myRecord', icon: IdCard, end: true },
    { to: '/patient/appointments', label: 'nav.appointments', icon: CalendarClock },
    { to: '/patient/prescriptions', label: 'nav.prescriptions', icon: Pill },
    // Who can see my record: sharing, the emergency card, and who looked.
    { to: '/patient/sharing', label: 'nav.sharing', icon: Share2, also: ['/patient/emergency-card', '/patient/access-log'] },
  ],
  doctor: [
    { to: '/doctor', label: 'nav.patients', icon: Users, end: true },
    { to: '/doctor/appointments', label: 'nav.appointments', icon: CalendarClock },
    { to: '/doctor/prescriptions', label: 'nav.prescriptions', icon: Pill },
    { to: '/doctor/emergency', label: 'nav.emergencyAccess', icon: Siren },
  ],
  pharmacist: [
    { to: '/pharmacy', label: 'nav.dispense', icon: ScanLine, end: true },
    { to: '/pharmacy/history', label: 'nav.history', icon: History },
  ],
  hospital_staff: [
    { to: '/hospital', label: 'nav.intake', icon: ClipboardPlus, end: true },
    { to: '/hospital/appointments', label: 'nav.appointments', icon: CalendarClock },
    { to: '/hospital/patients', label: 'nav.patients', icon: Users },
    { to: '/hospital/lab', label: 'nav.labResults', icon: FlaskConical },
  ],
  admin: [
    { to: '/admin', label: 'nav.staff', icon: UserPlus, end: true },
    { to: '/admin/facilities', label: 'nav.facilities', icon: Building2 },
    { to: '/admin/audit', label: 'nav.auditLog', icon: ScrollText },
    { to: '/admin/emergency', label: 'nav.emergencyReview', icon: ShieldAlert },
  ],
};

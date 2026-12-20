import type { TFunction } from 'i18next';
import type { AccountStatus, StaffAccountFieldsFragment } from '../gql/graphql';
import type { BadgeTone } from '../ui/Badge';

export type Staff = StaffAccountFieldsFragment;

export const STATUS_TONE: Record<AccountStatus, BadgeTone> = {
  pending_verification: 'info',
  active: 'success',
  suspended: 'warning',
  deactivated: 'neutral',
};

/** Where someone works, in one line: a doctor's hospitals, a staff member's hospital, a pharmacist's pharmacy. */
export function workplaceOf(s: Staff, t: TFunction): string {
  if (s.pharmacy) return s.pharmacy.name;
  if (s.hospitals.length) return s.hospitals.map((h) => h.name).join(', ');
  if (s.role === 'doctor') return t('admin.staff.privateClinic');
  return s.role === 'admin' ? '—' : t('admin.staff.noWorkplace');
}

/** The line under the workplace: a doctor's specialty or a staff member's job title. */
export const roleDetailOf = (s: Staff) => s.specialty ?? s.jobTitle ?? null;

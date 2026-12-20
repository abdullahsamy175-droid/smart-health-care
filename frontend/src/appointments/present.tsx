import type { TFunction } from 'i18next';
import type { AppointmentFieldsFragment, AppointmentStatus } from '../gql/graphql';
import { formatAppointment } from '../lib/format';
import { Badge, type BadgeTone } from '../ui/Badge';

export type Appointment = AppointmentFieldsFragment;

const TONE: Record<AppointmentStatus, BadgeTone> = { requested: 'warning', confirmed: 'success', completed: 'neutral', cancelled: 'neutral', no_show: 'critical' };

export function StatusBadge({ appointment: a, t, viewer }: { appointment: Appointment; t: TFunction; viewer: 'patient' | 'clinic' }) {
  const label =
    a.status === 'cancelled' && a.cancelledByPatient != null
      ? a.cancelledByPatient
        ? t(viewer === 'patient' ? 'appointments.cancelledByYou' : 'appointments.cancelledByPatient')
        : t('appointments.cancelledByClinic')
      : t(`appointments.status.${a.status}`);
  return <Badge tone={TONE[a.status]}>{label}</Badge>;
}

/** "Nile Valley Hospital", or "Dr Karim Fathy’s own clinic". */
export const placeOf = (a: Appointment, t: TFunction) => a.hospitalName ?? t('appointments.ownClinicOf', { doctor: a.doctorName });

/** True when the clinic set a time other than the one the patient asked for. */
export const timeChanged = (a: Appointment) => !!a.requestedStart && Date.parse(a.requestedStart) !== Date.parse(a.start);

/** Still to come (or waiting for a reply): what both sides act on. */
export const isUpcoming = (a: Appointment, now = Date.now()) => a.status === 'requested' || (a.status === 'confirmed' && Date.parse(a.end) > now);

export const when = (a: Appointment) => formatAppointment(a.start);

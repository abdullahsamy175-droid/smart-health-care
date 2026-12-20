import { useQuery } from '@apollo/client/react';
import { BellRing, CalendarCheck, Pill } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { AtAGlance } from '../../app/AtAGlance';
import { MyAppointmentsQuery } from '../../appointments/documents';
import { isUpcoming, placeOf, when } from '../../appointments/present';
import { MyRemindersQuery } from '../../patient/reminders';

/** The top of a patient's home: their next appointment, prescriptions to collect, and reminders. */
export function PatientGlance({ prescriptions }: { prescriptions: ReadonlyArray<{ status: string }> | null | undefined }) {
  const { t } = useTranslation();
  const appts = useQuery(MyAppointmentsQuery, { fetchPolicy: 'cache-and-network' });
  const reminders = useQuery(MyRemindersQuery, { fetchPolicy: 'cache-and-network' });
  if ((appts.error && !appts.data) || (reminders.error && !reminders.data)) return null;

  const next = (appts.data?.myAppointments ?? []).filter((a) => isUpcoming(a)).sort((a, b) => Date.parse(a.start) - Date.parse(b.start))[0];
  const toCollect = (prescriptions ?? []).filter((rx) => rx.status === 'issued' || rx.status === 'partially_dispensed').length;
  const reminderCount = reminders.data?.myReminders.length ?? 0;

  return (
    <AtAGlance
      label={t('glance.label')}
      loading={(appts.loading && !appts.data) || (reminders.loading && !reminders.data)}
      items={[
        {
          key: 'next',
          icon: CalendarCheck,
          label: t('glance.nextAppointment'),
          value: next ? when(next) : t('glance.noneBooked'),
          detail: next
            ? next.status === 'requested'
              ? t('glance.requestedWith', { doctor: next.doctorName })
              : `${next.doctorName} · ${placeOf(next, t)}`
            : t('glance.askForOne'),
          attention: next?.status === 'requested',
          to: '/patient/appointments',
        },
        { key: 'collect', icon: Pill, label: t('glance.readyToCollect'), value: toCollect, detail: toCollect > 0 ? t('glance.atPharmacy') : undefined, to: '/patient/prescriptions', attention: toCollect > 0 },
        { key: 'reminders', icon: BellRing, label: t('glance.reminders'), value: reminderCount > 0 ? t('glance.remindersOn', { count: reminderCount }) : t('glance.remindersOff'), to: '/patient/prescriptions' },
      ]}
    />
  );
}

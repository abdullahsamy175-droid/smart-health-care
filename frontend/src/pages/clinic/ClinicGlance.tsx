import { useQuery } from '@apollo/client/react';
import { CalendarCheck, CalendarClock, Users } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { AtAGlance } from '../../app/AtAGlance';
import { ClinicAppointmentsQuery } from '../../appointments/documents';
import { when } from '../../appointments/present';

/**
 * The top of a doctor's or hospital desk's home: requests waiting for a reply, the next booked
 * appointment, and how many patients share their record.
 */
export function ClinicGlance({ sharingCount, sharingLabel, sharingTo, appointmentsPath }: { sharingCount: number | undefined; sharingLabel: string; sharingTo: string; appointmentsPath: string }) {
  const { t } = useTranslation();
  const { data, loading, error } = useQuery(ClinicAppointmentsQuery, { variables: { past: false }, fetchPolicy: 'cache-and-network' });
  if (error && !data) return null;

  const list = data?.clinicAppointments ?? [];
  const waiting = list.filter((a) => a.status === 'requested').length;
  const next = list
    .filter((a) => a.status === 'confirmed' && Date.parse(a.end) > Date.now())
    .sort((a, b) => Date.parse(a.start) - Date.parse(b.start))[0];

  return (
    <AtAGlance
      label={t('glance.label')}
      loading={(loading && !data) || sharingCount === undefined}
      items={[
        { key: 'waiting', icon: CalendarClock, label: t('glance.waiting'), value: waiting, to: appointmentsPath, attention: waiting > 0 },
        { key: 'next', icon: CalendarCheck, label: t('glance.nextAppointment'), value: next ? when(next) : t('glance.noneBooked'), detail: next?.patientName, to: appointmentsPath },
        { key: 'sharing', icon: Users, label: sharingLabel, value: sharingCount ?? 0, to: sharingTo },
      ]}
    />
  );
}

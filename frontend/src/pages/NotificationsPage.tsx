import { useMutation, useQuery } from '@apollo/client/react';
import { Bell, BellRing, CalendarClock, FlaskConical, Pill, Share2, ShieldAlert, type LucideIcon } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Link } from 'react-router';
import type { Role } from '../app/navigation';
import { PageHeader } from '../app/PageHeader';
import { PageError, PageLoading } from '../app/PageStatus';
import { useAuth } from '../auth/AuthProvider';
import type { MyNotificationsQuery as NotificationsResult } from '../gql/graphql';
import { formatDateTime } from '../lib/format';
import { MarkNotificationsReadMutation, MyNotificationsQuery, UnreadNotificationsQuery } from '../notifications/documents';
import { Badge } from '../ui/Badge';
import { cx } from '../ui/cx';

type Notification = NotificationsResult['myNotifications'][number];
const ICON: Record<string, LucideIcon> = { prescription: Pill, lab_result: FlaskConical, consent: Share2, security: ShieldAlert, appointment: CalendarClock, reminder: BellRing };
const APPOINTMENTS: Partial<Record<Role, string>> = { patient: '/patient/appointments', doctor: '/doctor/appointments', hospital_staff: '/hospital/appointments' };

/** Where a notification leads, for the signed-in role (only to pages that exist for them). */
function linkFor(n: Notification, role: Role): string | undefined {
  if (n.type === 'appointment') return APPOINTMENTS[role];
  if (role !== 'patient') return undefined;
  switch (n.type) {
    case 'reminder':
      return '/patient/prescriptions';
    case 'prescription':
      return '/patient/prescriptions';
    case 'lab_result':
      return '/patient';
    case 'consent':
      return '/patient/sharing';
    case 'security':
      return '/patient/access-log';
    default:
      return undefined;
  }
}

/**
 * Everyone's notifications. Ones that were unread when the page opened stay marked "New" while
 * the page is open, and are marked read on the server as soon as they've been shown.
 */
export function NotificationsPage() {
  const { t } = useTranslation();
  const { user } = useAuth();
  const { data, loading, error, refetch } = useQuery(MyNotificationsQuery, { fetchPolicy: 'cache-and-network' });
  const [markRead] = useMutation(MarkNotificationsReadMutation, { refetchQueries: [{ query: UnreadNotificationsQuery }] });
  const [newIds, setNewIds] = useState<Set<string>>(new Set());
  const marked = useRef(new Set<string>());
  const list = data?.myNotifications ?? [];

  useEffect(() => {
    const unread = list.filter((n) => !n.readAt && !marked.current.has(n.id)).map((n) => n.id);
    if (unread.length === 0) return;
    for (const id of unread) marked.current.add(id);
    setNewIds((cur) => new Set([...cur, ...unread]));
    void markRead({ variables: { ids: unread } }).catch(() => {
      for (const id of unread) marked.current.delete(id);
    });
  }, [list, markRead]);

  return (
    <div className="flex max-w-3xl flex-col gap-6">
      <PageHeader title={t('notifications.title')} />
      {loading && !data ? (
        <PageLoading />
      ) : error && !data ? (
        <PageError error={error} onRetry={() => void refetch()} />
      ) : list.length === 0 ? (
        <p className="text-ink-muted">{t('notifications.empty')}</p>
      ) : (
        <ul aria-label={t('notifications.caption')} className="flex flex-col divide-y divide-line rounded-lg border border-line bg-surface">
          {list.map((n) => {
            const Icon = ICON[n.type] ?? Bell;
            const isNew = newIds.has(n.id);
            const to = user ? linkFor(n, user.role) : undefined;
            return (
              <li key={n.id} className={cx('flex gap-4 px-4 py-4', isNew && 'bg-id-50')}>
                <span className={cx('flex size-9 shrink-0 items-center justify-center rounded-md', n.type === 'security' ? 'bg-warning-50 text-warning-900' : 'bg-id-100 text-id-800')}>
                  <Icon aria-hidden className="size-5" />
                </span>
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1">
                    <p className="font-semibold">
                      {to ? (
                        <Link to={to} className="underline decoration-line-strong underline-offset-4 hover:decoration-id-700">
                          {n.title}
                        </Link>
                      ) : (
                        n.title
                      )}
                      {isNew && (
                        <span className="ms-2 align-middle">
                          <Badge tone="id">{t('notifications.unread')}</Badge>
                        </span>
                      )}
                    </p>
                    <time dateTime={n.createdAt} className="text-sm text-ink-muted">
                      {formatDateTime(n.createdAt)}
                    </time>
                  </div>
                  <p className="mt-0.5 text-ink-muted">{n.body}</p>
                </div>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}

import { useQuery } from '@apollo/client/react';
import { useEffect } from 'react';
import { Outlet, useLocation } from 'react-router';
import { useAuth } from '../auth/AuthProvider';
import { UnreadNotificationsQuery } from '../notifications/documents';
import { AppShell } from './AppShell';
import { PatientSearch } from './PatientSearch';

/** Every signed-in page: the shell with the person's own navigation and unread count. */
export function AppLayout() {
  const { user, signOut } = useAuth();
  const { pathname } = useLocation();
  // Re-checked on each page change rather than polled: a timer would keep the server session
  // busy while the person is away, and the idle sign-out should be the only clock that matters.
  const { data, refetch } = useQuery(UnreadNotificationsQuery, { skip: !user, fetchPolicy: 'cache-and-network' });
  useEffect(() => {
    if (user) void refetch().catch(() => undefined);
  }, [pathname, user, refetch]);

  if (!user) return null;
  return (
    <AppShell
      user={user}
      onSignOut={() => void signOut()}
      unreadCount={data?.myNotifications.length ?? 0}
      search={user.role === 'doctor' ? <PatientSearch to="/doctor" /> : user.role === 'hospital_staff' ? <PatientSearch to="/hospital" /> : undefined}
    >
      <Outlet />
    </AppShell>
  );
}

import { Outlet } from 'react-router';
import { useAuth } from '../auth/AuthProvider';
import { AppShell } from './AppShell';

/** Every signed-in page: the shell with the person's own navigation. */
export function AppLayout() {
  const { user, signOut } = useAuth();
  if (!user) return null;
  return (
    <AppShell user={user} onSignOut={() => void signOut()}>
      <Outlet />
    </AppShell>
  );
}

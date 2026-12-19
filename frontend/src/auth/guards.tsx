import { LoaderCircle } from 'lucide-react';
import type { ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { Navigate, Outlet, useLocation } from 'react-router';
import { NAVIGATION, type Role } from '../app/navigation';
import { AuthProvider, useAuth } from './AuthProvider';

/** Where each role lands after signing in: the first item of its navigation. */
export const homeFor = (role: Role) => NAVIGATION[role][0]!.to;

/** Root of every route: the session is available everywhere below. */
export function AuthRoot() {
  return (
    <AuthProvider>
      <Outlet />
    </AuthProvider>
  );
}

export function FullPageLoading() {
  const { t } = useTranslation();
  return (
    <div role="status" className="flex min-h-dvh items-center justify-center gap-2 text-ink-muted">
      <LoaderCircle aria-hidden className="size-5 animate-spin" />
      {t('common.loading')}
    </div>
  );
}

/** Signed-in pages. Anyone else goes to sign-in, and comes back here afterwards. */
export function RequireAuth() {
  const { status } = useAuth();
  const location = useLocation();
  if (status === 'loading') return <FullPageLoading />;
  if (status === 'signed-out') return <Navigate to="/sign-in" replace state={{ from: location.pathname + location.search }} />;
  return <Outlet />;
}

/** A page for some roles only; others are sent to their own home. */
export function RequireRole({ roles, children }: { roles: Role[]; children: ReactNode }) {
  const { user } = useAuth();
  if (!user) return null;
  return roles.includes(user.role) ? children : <Navigate to={homeFor(user.role)} replace />;
}

/** Sign-in, registration and activation: once signed in, go where the person was heading. */
export function PublicOnly() {
  const { status, user } = useAuth();
  const location = useLocation();
  if (status === 'loading') return <FullPageLoading />;
  if (user) {
    const from = (location.state as { from?: string } | null)?.from;
    return <Navigate to={from ?? homeFor(user.role)} replace />;
  }
  return <Outlet />;
}

export function RootRedirect() {
  const { status, user } = useAuth();
  if (status === 'loading') return <FullPageLoading />;
  return <Navigate to={user ? homeFor(user.role) : '/sign-in'} replace />;
}

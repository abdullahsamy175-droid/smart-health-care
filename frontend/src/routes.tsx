import { createBrowserRouter, type RouteObject } from 'react-router';
import { AppLayout } from './app/AppLayout';
import type { Role } from './app/navigation';
import { AuthRoot, PublicOnly, RequireAuth, RequireRole, RootRedirect } from './auth/guards';
import { ActivatePage } from './pages/auth/ActivatePage';
import { RegisterPage } from './pages/auth/RegisterPage';
import { SignInPage } from './pages/auth/SignInPage';
import { VerifyEmailPage } from './pages/auth/VerifyEmailPage';
import { HomePage } from './pages/HomePage';
import { NotFoundPage } from './pages/NotFoundPage';
import { SectionPage } from './pages/SectionPage';

/** A role's area: its home and every page under it, for that role only. */
const area = (path: string, roles: Role[]): RouteObject => ({
  path: `${path}/*`,
  element: (
    <RequireRole roles={roles}>
      <SectionPage />
    </RequireRole>
  ),
});

export const routes: RouteObject[] = [
  {
    element: <AuthRoot />,
    children: [
      { path: '/', element: <RootRedirect /> },
      {
        element: <PublicOnly />,
        children: [
          { path: '/sign-in', element: <SignInPage /> },
          { path: '/register', element: <RegisterPage /> },
          { path: '/verify-email', element: <VerifyEmailPage /> },
          { path: '/activate', element: <ActivatePage /> },
        ],
      },
      {
        element: <RequireAuth />,
        children: [
          {
            element: <AppLayout />,
            children: [
              area('/patient', ['patient']),
              area('/doctor', ['doctor']),
              area('/pharmacy', ['pharmacist']),
              area('/hospital', ['hospital_staff']),
              area('/admin', ['admin']),
              area('/notifications', ['patient', 'doctor', 'pharmacist', 'hospital_staff']),
            ],
          },
        ],
      },
      // API and database status, for checking a deployment.
      { path: '/status', element: <HomePage /> },
      // Component gallery: development builds only, and loaded on demand.
      ...(import.meta.env.DEV ? [{ path: '/design', lazy: async () => ({ Component: (await import('./pages/DesignPage')).DesignPage }) }] : []),
      { path: '*', element: <NotFoundPage /> },
    ],
  },
];

export const router = createBrowserRouter(routes);

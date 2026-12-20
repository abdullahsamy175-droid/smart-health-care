import { createBrowserRouter, Outlet, type RouteObject } from 'react-router';
import { AppLayout } from './app/AppLayout';
import { AuthRoot, PublicOnly, RequireAuth, RequireRole, RootRedirect } from './auth/guards';
import { ActivatePage } from './pages/auth/ActivatePage';
import { RegisterPage } from './pages/auth/RegisterPage';
import { SignInPage } from './pages/auth/SignInPage';
import { VerifyEmailPage } from './pages/auth/VerifyEmailPage';
import { HomePage } from './pages/HomePage';
import { NotFoundPage } from './pages/NotFoundPage';
import { NotificationsPage } from './pages/NotificationsPage';

/**
 * Each role's pages load on first visit (their own script file), so a patient's phone never
 * downloads the doctor's screens. `page` names the module and the component it exports.
 */
const page = (load: () => Promise<Record<string, unknown>>, name: string): Pick<RouteObject, 'lazy'> => ({
  lazy: async () => ({ Component: (await load())[name] as React.ComponentType }),
});

export const routes: RouteObject[] = [
  {
    element: <AuthRoot />,
    children: [
      { path: '/', element: <RootRedirect /> },
      // An emergency card's QR code: open to anyone, signed in or not.
      { path: '/emergency', ...page(() => import('./pages/EmergencyCardViewPage'), 'EmergencyCardViewPage') },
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
              {
                path: '/patient',
                element: (
                  <RequireRole roles={['patient']}>
                    <Outlet />
                  </RequireRole>
                ),
                children: [
                  { index: true, ...page(() => import('./pages/patient/MyRecordPage'), 'MyRecordPage') },
                  { path: 'sharing', ...page(() => import('./pages/patient/SharingPage'), 'SharingPage') },
                  { path: 'emergency-card', ...page(() => import('./pages/patient/EmergencyCardPage'), 'EmergencyCardPage') },
                  { path: 'appointments', ...page(() => import('./pages/patient/AppointmentsPage'), 'AppointmentsPage') },
                  { path: 'access-log', ...page(() => import('./pages/patient/AccessLogPage'), 'AccessLogPage') },
                  { path: 'prescriptions', ...page(() => import('./pages/patient/PrescriptionsPage'), 'PrescriptionsPage') },
                  { path: '*', element: <NotFoundPage embedded /> },
                ],
              },
              {
                path: '/doctor',
                element: (
                  <RequireRole roles={['doctor']}>
                    <Outlet />
                  </RequireRole>
                ),
                children: [
                  { index: true, ...page(() => import('./pages/doctor/PatientsPage'), 'PatientsPage') },
                  { path: 'patients/:patientId', ...page(() => import('./pages/doctor/PatientRecordPage'), 'PatientRecordPage') },
                  { path: 'patients/:patientId/prescribe', ...page(() => import('./pages/doctor/PrescribePage'), 'PrescribePage') },
                  { path: 'appointments', ...page(() => import('./pages/clinic/ClinicAppointmentsPage'), 'ClinicAppointmentsPage') },
                  { path: 'prescriptions', ...page(() => import('./pages/doctor/IssuedPrescriptionsPage'), 'IssuedPrescriptionsPage') },
                  { path: 'emergency', ...page(() => import('./pages/doctor/EmergencyPage'), 'EmergencyPage') },
                  { path: '*', element: <NotFoundPage embedded /> },
                ],
              },
              {
                path: '/pharmacy',
                element: (
                  <RequireRole roles={['pharmacist']}>
                    <Outlet />
                  </RequireRole>
                ),
                children: [
                  { index: true, ...page(() => import('./pages/pharmacy/DispensePage'), 'DispensePage') },
                  { path: 'history', ...page(() => import('./pages/pharmacy/HistoryPage'), 'HistoryPage') },
                  { path: '*', element: <NotFoundPage embedded /> },
                ],
              },
              {
                path: '/hospital',
                element: (
                  <RequireRole roles={['hospital_staff']}>
                    <Outlet />
                  </RequireRole>
                ),
                children: [
                  { index: true, ...page(() => import('./pages/hospital/IntakePage'), 'IntakePage') },
                  { path: 'appointments', ...page(() => import('./pages/clinic/ClinicAppointmentsPage'), 'ClinicAppointmentsPage') },
                  { path: 'patients', ...page(() => import('./pages/hospital/PatientsPage'), 'HospitalPatientsPage') },
                  { path: 'patients/:patientId', ...page(() => import('./pages/hospital/StaffRecordPage'), 'StaffRecordPage') },
                  { path: 'patients/:patientId/results', ...page(() => import('./pages/hospital/LabResultsPage'), 'LabResultsPage') },
                  { path: 'lab', ...page(() => import('./pages/hospital/LabQueuePage'), 'LabQueuePage') },
                  { path: '*', element: <NotFoundPage embedded /> },
                ],
              },
              {
                path: '/admin',
                element: (
                  <RequireRole roles={['admin']}>
                    <Outlet />
                  </RequireRole>
                ),
                children: [
                  { index: true, ...page(() => import('./pages/admin/StaffPage'), 'StaffPage') },
                  { path: 'invite', ...page(() => import('./pages/admin/InviteStaffPage'), 'InviteStaffPage') },
                  { path: 'facilities', ...page(() => import('./pages/admin/FacilitiesPage'), 'FacilitiesPage') },
                  { path: 'audit', ...page(() => import('./pages/admin/AuditPage'), 'AuditPage') },
                  { path: 'emergency', ...page(() => import('./pages/admin/EmergencyReviewPage'), 'EmergencyReviewPage') },
                  { path: '*', element: <NotFoundPage embedded /> },
                ],
              },
              { path: '/notifications', element: <NotificationsPage /> },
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

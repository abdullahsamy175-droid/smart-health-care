import { createBrowserRouter, type RouteObject } from 'react-router';
import { HomePage } from './pages/HomePage';
import { NotFoundPage } from './pages/NotFoundPage';

export const routes: RouteObject[] = [
  { path: '/', element: <HomePage /> },
  // Component gallery: development builds only, and loaded on demand.
  ...(import.meta.env.DEV
    ? [{ path: '/design', lazy: async () => ({ Component: (await import('./pages/DesignPage')).DesignPage }) }]
    : []),
  { path: '*', element: <NotFoundPage /> },
];

export const router = createBrowserRouter(routes);

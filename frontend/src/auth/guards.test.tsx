import { MockedProvider } from '@apollo/client/testing/react';
import { render, screen, waitFor } from '@testing-library/react';
import { createMemoryRouter, RouterProvider } from 'react-router';
import { afterEach, describe, expect, it } from 'vitest';
import type { Role } from '../gql/graphql';
import { routes } from '../routes';
import { authPayload, mockAuthFetch, resetSession, unauthenticated } from '../test/auth';

/** Opens a path with the session the refresh cookie would restore (or none). */
function open(path: string, role?: Role) {
  mockAuthFetch((op) => (op === 'RefreshSession' && role ? { data: { refreshSession: authPayload(role) } } : unauthenticated('MISSING_TOKEN')));
  const router = createMemoryRouter(routes, { initialEntries: [path] });
  render(
    <MockedProvider>
      <RouterProvider router={router} />
    </MockedProvider>,
  );
  return router;
}

afterEach(resetSession);

describe('routing by sign-in and role', () => {
  it('sends people who are not signed in to sign-in, remembering where they were going', async () => {
    const router = open('/doctor/patients');
    expect(await screen.findByRole('heading', { name: 'Sign in' })).toBeInTheDocument();
    expect(router.state.location.pathname).toBe('/sign-in');
    expect(router.state.location.state).toEqual({ from: '/doctor/patients' });
  });

  it('sends each role from / to its own home', async () => {
    const router = open('/', 'pharmacist');
    expect(await screen.findByRole('heading', { name: 'Dispense a prescription' })).toBeInTheDocument();
    expect(router.state.location.pathname).toBe('/pharmacy');
  });

  it('keeps people out of another role’s pages', async () => {
    const router = open('/admin', 'patient');
    await waitFor(() => expect(router.state.location.pathname).toBe('/patient'));
    expect(screen.queryByRole('heading', { name: 'Welcome, Hana Mostafa' })).not.toBeInTheDocument();
  });

  it('skips sign-in for someone already signed in', async () => {
    const router = open('/sign-in', 'doctor');
    expect(await screen.findByRole('heading', { name: 'Patients' })).toBeInTheDocument();
    expect(router.state.location.pathname).toBe('/doctor');
  });
});

import { MockedProvider } from '@apollo/client/testing/react';
import { render, screen } from '@testing-library/react';
import { createMemoryRouter, RouterProvider } from 'react-router';
import { describe, expect, it } from 'vitest';
import { routes } from './routes';

describe('routes', () => {
  it('shows a not-found page with a way home for unknown addresses', async () => {
    const router = createMemoryRouter(routes, { initialEntries: ['/no/such/page'] });
    render(<MockedProvider><RouterProvider router={router} /></MockedProvider>);
    expect(await screen.findByRole('heading', { name: 'Page not found' })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Go to the home page' })).toHaveAttribute('href', '/');
  });
});

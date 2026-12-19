import { MockedProvider } from '@apollo/client/testing/react';
import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { HealthQuery, HomePage } from './HomePage';

const ok = { request: { query: HealthQuery }, result: { data: { health: { __typename: 'Health', status: 'ok', database: 'connected' } } } };
const down = { request: { query: HealthQuery }, error: new Error('Failed to fetch') };

describe('HomePage', () => {
  it('shows the API and database status', async () => {
    render(<MockedProvider mocks={[ok]}><HomePage /></MockedProvider>);
    expect(screen.getByRole('heading', { name: 'Smart HealthCare' })).toBeInTheDocument();
    expect(screen.getByRole('status')).toHaveTextContent('Checking the connection');
    expect(await screen.findByText('Server connected. Database: connected.')).toBeInTheDocument();
  });

  it('says so when the server cannot be reached', async () => {
    render(<MockedProvider mocks={[down]}><HomePage /></MockedProvider>);
    expect(await screen.findByText(/Can’t reach the server/)).toBeInTheDocument();
  });
});

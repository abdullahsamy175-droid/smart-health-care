import { MockedProvider } from '@apollo/client/testing/react';
import { act, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { authPayload, mockAuthFetch, resetSession } from '../test/auth';
import { AuthProvider, useAuth } from './AuthProvider';
import { getSession, getSignOutReason, startSession } from './session';

function WhoAmI() {
  const { status, user } = useAuth();
  return <p>{status === 'signed-in' ? `Signed in: ${user?.fullName}` : status}</p>;
}

const renderProvider = () =>
  render(
    <MockedProvider>
      <AuthProvider>
        <WhoAmI />
      </AuthProvider>
    </MockedProvider>,
  );

const minutes = (n: number) => act(() => vi.advanceTimersByTime(n * 60_000));

describe('AuthProvider', () => {
  afterEach(() => {
    vi.useRealTimers();
    resetSession();
    localStorage.clear();
  });

  it('restores the session after a page load', async () => {
    mockAuthFetch(() => ({ data: { refreshSession: authPayload('patient') } }));
    renderProvider();
    expect(screen.getByText('loading')).toBeInTheDocument();
    expect(await screen.findByText('Signed in: Sara Ali')).toBeInTheDocument();
  });

  it('is signed out when there is no session to restore', async () => {
    mockAuthFetch(() => ({ data: null, errors: [{ message: 'x', extensions: { code: 'UNAUTHENTICATED', reason: 'MISSING_TOKEN' } }] }));
    renderProvider();
    expect(await screen.findByText('signed-out')).toBeInTheDocument();
  });

  describe('after 30 minutes without activity', () => {
    beforeEach(() => {
      vi.useFakeTimers();
      startSession(authPayload('doctor', 'abc', 60 * 60_000));
      mockAuthFetch(() => ({ data: { logout: true } }));
    });

    it('warns two minutes before, then signs out', () => {
      renderProvider();
      minutes(27);
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
      minutes(1.1);
      expect(screen.getByRole('dialog', { name: 'Are you still there?' })).toBeInTheDocument();
      minutes(2);
      expect(getSession()).toBeNull();
      expect(getSignOutReason()).toBe('idle');
      expect(screen.getByText('signed-out')).toBeInTheDocument();
    });

    it('starts the 30 minutes again on any key press or click', () => {
      renderProvider();
      minutes(20);
      fireEvent.keyDown(window, { key: 'Tab' });
      minutes(20);
      expect(getSession()).not.toBeNull();
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    });

    it('counts activity in other tabs', () => {
      renderProvider();
      minutes(25);
      act(() => {
        window.dispatchEvent(new StorageEvent('storage', { key: 'shc:last-activity', newValue: String(Date.now()) }));
      });
      minutes(25);
      expect(getSession()).not.toBeNull();
    });

    it('lets people stay signed in from the warning', () => {
      renderProvider();
      minutes(28.5);
      fireEvent.click(screen.getByRole('button', { name: 'Stay signed in' }));
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
      minutes(10);
      expect(getSession()).not.toBeNull();
    });
  });
});

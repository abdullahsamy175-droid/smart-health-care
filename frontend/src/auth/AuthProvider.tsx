import { useApolloClient } from '@apollo/client/react';
import { createContext, useCallback, useContext, useEffect, useMemo, useReducer, useRef, useState, useSyncExternalStore, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { Button } from '../ui/Button';
import { Dialog } from '../ui/Dialog';
import { getLastServerTouch, getSession, refreshSession, signOut as endAndTellServer, subscribe, type SessionUser, type SignOutReason } from './session';

export type AuthStatus = 'loading' | 'signed-in' | 'signed-out';

interface AuthContextValue {
  status: AuthStatus;
  user: SessionUser | null;
  signOut: (reason?: SignOutReason) => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export function useAuth(): AuthContextValue {
  const value = useContext(AuthContext);
  if (!value) throw new Error('useAuth must be used inside <AuthProvider>');
  return value;
}

/**
 * Restores the session after a page load (from the refresh cookie), signs out after 30 minutes
 * without activity, and clears cached patient data whenever the signed-in person changes.
 */
export function AuthProvider({ children }: { children: ReactNode }) {
  const session = useSyncExternalStore(subscribe, getSession, getSession);
  const [restoring, setRestoring] = useState(() => !getSession());
  const client = useApolloClient();

  useEffect(() => {
    if (!restoring) return;
    let active = true;
    refreshSession()
      .catch(() => undefined) // Server unreachable: show the sign-in page, which says so on submit.
      .finally(() => active && setRestoring(false));
    return () => {
      active = false;
    };
  }, [restoring]);

  // Nothing one person loaded may stay in memory for the next person at a shared computer.
  const userId = session?.user.id;
  const previousUser = useRef(userId);
  useEffect(() => {
    if (previousUser.current && previousUser.current !== userId) void client.clearStore();
    previousUser.current = userId;
  }, [userId, client]);

  const signOut = useCallback((reason?: SignOutReason) => endAndTellServer(reason), []);
  const value = useMemo<AuthContextValue>(
    () => ({ status: session ? 'signed-in' : restoring ? 'loading' : 'signed-out', user: session?.user ?? null, signOut }),
    [session, restoring, signOut],
  );

  return (
    <AuthContext.Provider value={value}>
      {children}
      {session && <IdleGuard />}
    </AuthContext.Provider>
  );
}

export const IDLE_LIMIT_MS = 30 * 60_000;
export const IDLE_WARNING_MS = 2 * 60_000;
/** While someone is active, let the server know at least this often (its idle limit is 30 minutes too). */
const SERVER_TOUCH_MS = 10 * 60_000;
const ACTIVITY_KEY = 'shc:last-activity';
const ACTIVITY_EVENTS = ['pointerdown', 'keydown', 'wheel', 'touchstart'] as const;

/**
 * Signs out after 30 minutes without a click, key press or scroll in any tab, with a warning two
 * minutes before (WCAG 2.2.1: people can ask for more time). Activity is shared between tabs.
 */
function IdleGuard() {
  const { t } = useTranslation();
  const lastActivity = useRef(Date.now());
  const lastKeepAlive = useRef(0);
  const [now, setNow] = useState(() => Date.now());
  // Activity lives in a ref (it changes on every key press); this re-renders when it matters.
  const [, rerender] = useReducer((n: number) => n + 1, 0);

  const recordActivity = useCallback((force = false) => {
    const time = Date.now();
    if (!force && time - lastActivity.current < 5_000) return;
    lastActivity.current = time;
    try {
      localStorage.setItem(ACTIVITY_KEY, String(time));
    } catch {
      // Storage blocked: activity is still tracked in this tab.
    }
  }, []);

  useEffect(() => {
    recordActivity(true);
    const onActivity = () => recordActivity();
    const onStorage = (event: StorageEvent) => {
      if (event.key === ACTIVITY_KEY && event.newValue) lastActivity.current = Math.max(lastActivity.current, Number(event.newValue));
    };
    for (const name of ACTIVITY_EVENTS) window.addEventListener(name, onActivity, { capture: true, passive: true });
    window.addEventListener('storage', onStorage);
    const timer = window.setInterval(() => setNow(Date.now()), 1_000);
    return () => {
      for (const name of ACTIVITY_EVENTS) window.removeEventListener(name, onActivity, { capture: true });
      window.removeEventListener('storage', onStorage);
      window.clearInterval(timer);
    };
  }, [recordActivity]);

  const idle = now - lastActivity.current;
  const remaining = IDLE_LIMIT_MS - idle;

  useEffect(() => {
    if (remaining <= 0) void endAndTellServer('idle');
    else if (idle < 60_000 && Date.now() - getLastServerTouch() > SERVER_TOUCH_MS && Date.now() - lastKeepAlive.current > 60_000) {
      // Once a minute at most, so being offline doesn't mean a request every second.
      lastKeepAlive.current = Date.now();
      void refreshSession().catch(() => undefined);
    }
  }, [idle, remaining]);

  const stay = () => {
    recordActivity(true);
    setNow(Date.now());
    rerender();
    void refreshSession().catch(() => undefined);
  };

  const seconds = Math.max(0, Math.ceil(remaining / 1000));
  const countdown = `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`;

  return (
    <Dialog
      open={remaining > 0 && remaining <= IDLE_WARNING_MS}
      onClose={stay}
      title={t('auth.idle.title')}
      description={t('auth.idle.body', { time: countdown })}
      footer={
        <>
          <Button variant="secondary" onClick={() => void endAndTellServer('signed_out')}>
            {t('shell.signOut')}
          </Button>
          <Button onClick={stay}>{t('auth.idle.stay')}</Button>
        </>
      }
    />
  );
}

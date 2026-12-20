import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router';
import { describe, expect, it, vi } from 'vitest';
import { AppShell } from './AppShell';
import { NAVIGATION, type Role } from './navigation';

const renderShell = (role: Role, onSignOut = vi.fn(), search?: React.ReactNode) =>
  render(
    <MemoryRouter initialEntries={[NAVIGATION[role][0]!.to]}>
      <AppShell user={{ fullName: 'Sara Ali', email: 'sara.ali@demo.test', role }} onSignOut={onSignOut} search={search}>
        <p>Page content</p>
      </AppShell>
    </MemoryRouter>,
  );

describe('AppShell', () => {
  it.each(Object.keys(NAVIGATION) as Role[])('shows the %s navigation, marking the current page', (role) => {
    renderShell(role);
    // Two navigations (top bar for wide screens, bottom bar for phones) with the same items.
    const navs = screen.getAllByRole('navigation', { name: 'Main navigation' });
    expect(navs).toHaveLength(2);
    expect(screen.getAllByRole('link', { current: 'page' })).toHaveLength(2);
    expect(NAVIGATION[role].length).toBeLessThanOrEqual(4); // fits a phone's bottom bar
    expect(screen.getByRole('link', { name: 'Notifications' })).toHaveAttribute('href', '/notifications');
  });

  it('keeps Sharing marked on its other pages (emergency card, who viewed)', () => {
    render(
      <MemoryRouter initialEntries={['/patient/emergency-card']}>
        <AppShell user={{ fullName: 'Sara Ali', email: 'sara.ali@demo.test', role: 'patient' }} onSignOut={vi.fn()}>
          <p>Page content</p>
        </AppShell>
      </MemoryRouter>,
    );
    const sharing = screen.getAllByRole('link', { name: 'Sharing' });
    expect(sharing).toHaveLength(2);
    for (const link of sharing) expect(link).toHaveAttribute('aria-current', 'true');
    expect(screen.queryAllByRole('link', { current: 'page' })).toHaveLength(0);
  });

  it('opens the search below wide screens, focusing it, and closes it with Escape', async () => {
    renderShell('doctor', vi.fn(), <input aria-label="National ID" />);
    const toggle = screen.getByRole('button', { name: 'Search by National ID' });
    await userEvent.click(toggle);
    expect(toggle).toHaveAttribute('aria-expanded', 'true');
    const fields = screen.getAllByRole('textbox', { name: 'National ID' }); // the wide-screen one and the panel's
    expect(fields[1]).toHaveFocus();
    await userEvent.keyboard('{Escape}');
    expect(toggle).toHaveAttribute('aria-expanded', 'false');
    expect(toggle).toHaveFocus();
  });

  it('shows who is acting in the top bar', () => {
    renderShell('doctor');
    expect(screen.getByRole('button', { name: 'Sara Ali Doctor: account menu' })).toHaveTextContent('Sara Ali Doctor');
  });

  it('offers a skip link to the main content', () => {
    renderShell('doctor');
    expect(screen.getByRole('link', { name: 'Skip to main content' })).toHaveAttribute('href', '#main');
    expect(screen.getByRole('main')).toHaveAttribute('id', 'main');
  });

  it('opens the account menu, signs out, and closes on Escape with focus back on the button', async () => {
    const onSignOut = vi.fn();
    renderShell('patient', onSignOut);
    const menuButton = screen.getByRole('button', { name: 'Sara Ali Patient: account menu' });
    await userEvent.click(menuButton);
    expect(menuButton).toHaveAttribute('aria-expanded', 'true');
    expect(screen.getByText('Patient · sara.ali@demo.test')).toBeInTheDocument();
    await userEvent.keyboard('{Escape}');
    expect(menuButton).toHaveAttribute('aria-expanded', 'false');
    expect(menuButton).toHaveFocus();
    await userEvent.click(menuButton);
    await userEvent.click(screen.getByRole('button', { name: 'Sign out' }));
    expect(onSignOut).toHaveBeenCalled();
  });
});

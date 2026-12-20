import type { MockLink } from '@apollo/client/testing';
import { MockedProvider } from '@apollo/client/testing/react';
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import axe from 'axe-core';
import type { ReactNode } from 'react';
import { MemoryRouter } from 'react-router';
import { afterEach, describe, expect, it } from 'vitest';
import { AuthProvider } from '../../auth/AuthProvider';
import { startSession } from '../../auth/session';
import { MarkNotificationsReadMutation, MyNotificationsQuery, UnreadNotificationsQuery } from '../../notifications/documents';
import { ChangeConsentMutation, DirectoryQuery, GrantConsentMutation, RevokeConsentMutation } from '../../patient/documents';
import { authPayload, resetSession } from '../../test/auth';
import { accessLogMock, breakGlassEntry, entry, consentsMock, recordMock, remindersMock, saraAccessLog, saraConsents, SARA_KARIM_CONSENT } from '../../test/patient';
import { NotificationsPage } from '../NotificationsPage';
import { AccessLogPage } from './AccessLogPage';
import { MyRecordPage } from './MyRecordPage';
import { PrescriptionsPage } from './PrescriptionsPage';
import { SharingPage } from './SharingPage';

function show(page: ReactNode, mocks: MockLink.MockedResponse[]) {
  return render(
    <MockedProvider mocks={mocks}>
      <MemoryRouter>
        <main>{page}</main>
      </MemoryRouter>
    </MockedProvider>,
  );
}

async function noAxeViolations(container: HTMLElement) {
  const result = await axe.run(container, { rules: { 'color-contrast': { enabled: false } } });
  expect(result.violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target.join(' ')).join(', ')}`)).toEqual([]);
}

afterEach(resetSession);

describe('MyRecordPage', () => {
  it('leads with who this is and what could hurt them', async () => {
    const { container } = show(<MyRecordPage />, [recordMock()]);
    expect(await screen.findByRole('heading', { level: 2, name: 'Sara Ali' })).toBeInTheDocument();
    expect(screen.getByText('Severe allergy: Amoxicillin')).toBeInTheDocument();
    expect(screen.getByText('Long-term: Asthma')).toBeInTheDocument();
    expect(screen.getByText('Palpitations after starting inhaler')).toBeInTheDocument();
    await noAxeViolations(container);
  });

  it('checks a phone number before saving contact details', async () => {
    show(<MyRecordPage />, [recordMock()]);
    fireEvent.click(await screen.findByRole('button', { name: /Edit/ }));
    const dialog = await screen.findByRole('dialog');
    fireEvent.change(within(dialog).getByLabelText(/^Mobile number/), { target: { value: '12ab' } });
    fireEvent.click(within(dialog).getByRole('button', { name: 'Save' }));
    expect(await within(dialog).findByText('Enter a mobile number like 010 1234 5678.')).toBeInTheDocument();
  });

  it('opens on the whole history, newest first, with filters that narrow it', async () => {
    const { container } = show(<MyRecordPage />, [recordMock()]);
    expect(await screen.findByRole('tab', { name: 'History', selected: true })).toBeInTheDocument();
    const titles = () => screen.getAllByRole('heading', { level: 4 }).map((h) => h.textContent);
    expect(titles()).toEqual([
      'Complete blood count and thyroid function ordered',
      'Prescribed Paracetamol',
      'Follow-up visit',
      'Collected at Lotus Pharmacy',
      'Moderate persistent asthma J45.40',
      'Prescribed Salbutamol',
      'Outpatient visit',
    ]);
    expect(screen.getByRole('status')).toHaveTextContent('7 events');
    // Where the inhaler was collected, and which prescription it came from.
    expect(screen.getByText(/^From the prescription by Dr Amal Hassan/)).toBeInTheDocument();

    fireEvent.change(screen.getByLabelText('Where'), { target: { value: 'Lotus Pharmacy' } });
    expect(titles()).toEqual(['Collected at Lotus Pharmacy']);
    expect(screen.getByRole('status')).toHaveTextContent('1 of 7 events match');

    fireEvent.click(screen.getByRole('button', { name: 'Clear filters' }));
    fireEvent.change(screen.getByLabelText(/^Search the history/), { target: { value: 'salbutamol' } });
    expect(titles()).toEqual(['Collected at Lotus Pharmacy', 'Prescribed Salbutamol']);

    fireEvent.click(screen.getByRole('button', { name: 'Clear filters' }));
    fireEvent.click(screen.getByLabelText('Visits (2)'));
    fireEvent.click(screen.getByLabelText('Prescriptions (2)'));
    expect(titles()).not.toContain('Outpatient visit');
    expect(titles()).not.toContain('Prescribed Paracetamol');

    fireEvent.change(screen.getByLabelText(/^Search the history/), { target: { value: 'no such thing' } });
    expect(screen.getByText('Nothing matches these filters.')).toBeInTheDocument();
    await noAxeViolations(container);
  });
});

describe('SharingPage', () => {
  it('lists who can see what, with hospital coverage spelled out', async () => {
    const { container } = show(<SharingPage />, [consentsMock()]);
    const karim = await screen.findByRole('listitem', { name: 'Dr Karim Fathy' });
    expect(within(karim).getByText('Allergies')).toBeInTheDocument();
    expect(within(karim).queryByText('Visits')).not.toBeInTheDocument();
    expect(screen.getByText(/Includes this hospital’s doctors and staff/)).toBeInTheDocument();
    await noAxeViolations(container);
  });

  it('stops sharing only after confirming', async () => {
    const after = saraConsents().map((c) => (c.id === SARA_KARIM_CONSENT ? { ...c, status: 'revoked' as const, revokedAt: new Date().toISOString() } : c));
    show(<SharingPage />, [
      consentsMock(),
      { request: { query: RevokeConsentMutation, variables: { id: SARA_KARIM_CONSENT } }, result: { data: { revokeConsent: after[0] } } },
      consentsMock(after),
    ]);
    fireEvent.click(await screen.findByRole('button', { name: 'Stop sharing with Dr Karim Fathy' }));
    const dialog = await screen.findByRole('dialog', { name: 'Stop sharing with Dr Karim Fathy?' });
    fireEvent.click(within(dialog).getByRole('button', { name: 'Stop sharing' }));
    expect(await screen.findByText('You stopped sharing with Dr Karim Fathy.')).toBeInTheDocument();
    expect(await screen.findByRole('heading', { name: 'Past sharing' })).toBeInTheDocument();
  });

  it('changes what a doctor sees in one step, starting from what they see now', async () => {
    const karim = saraConsents()[0];
    const changed = { ...karim, id: 'consent-karim-2', scopes: ['demographics', 'diagnoses', 'prescriptions', 'allergies'] };
    show(<SharingPage />, [
      consentsMock(),
      {
        request: { query: ChangeConsentMutation, variables: { id: SARA_KARIM_CONSENT, scopes: changed.scopes, expiresAt: null } },
        result: { data: { changeConsent: changed } },
      },
      consentsMock([{ ...karim, status: 'revoked', revokedAt: new Date().toISOString() }, changed, saraConsents()[1]] as never),
    ]);
    fireEvent.click(await screen.findByRole('button', { name: 'Change sharing with Dr Karim Fathy' }));
    const dialog = await screen.findByRole('dialog');
    const longTerm = within(dialog).getByRole('checkbox', { name: /Long-term conditions/ });
    expect(longTerm).toBeChecked();
    expect(within(dialog).getByRole('checkbox', { name: /Visits/ })).not.toBeChecked();
    fireEvent.click(longTerm);
    fireEvent.click(within(dialog).getByRole('button', { name: 'Save changes' }));
    expect(await screen.findByText('Sharing with Dr Karim Fathy updated.')).toBeInTheDocument();
  });

  it('shares with someone found by name, and asks for what is missing first', async () => {
    const granted = { ...saraConsents()[0], id: 'consent-new', granteeId: 'pharmacy-lotus', granteeType: 'pharmacy', granteeName: 'Lotus Pharmacy', scopes: ['prescriptions'] };
    show(<SharingPage />, [
      consentsMock([]),
      {
        request: { query: DirectoryQuery, variables: { search: 'lot', doctors: false, hospitals: false, pharmacies: true } },
        result: { data: { pharmacies: [{ __typename: 'Pharmacy', id: 'pharmacy-lotus', name: 'Lotus Pharmacy', city: 'Nasr City', governorate: 'Cairo' }] } },
      },
      {
        request: { query: GrantConsentMutation, variables: { input: { granteeType: 'pharmacy', granteeId: 'pharmacy-lotus', scopes: ['prescriptions'], expiresAt: null } } },
        result: { data: { grantConsent: granted } },
      },
      consentsMock([granted] as never),
    ]);
    fireEvent.click(await screen.findByRole('button', { name: 'Share my record' }));
    const dialog = await screen.findByRole('dialog', { name: 'Share my record' });
    fireEvent.click(within(dialog).getByRole('button', { name: 'Share' }));
    expect(within(dialog).getByText('Choose at least one part of your record.')).toBeInTheDocument();
    expect(within(dialog).getByRole('searchbox')).toHaveFocus();

    fireEvent.click(within(dialog).getByRole('radio', { name: 'Pharmacy' }));
    expect(within(dialog).getAllByRole('checkbox')).toHaveLength(2);
    fireEvent.change(within(dialog).getByRole('searchbox'), { target: { value: 'lot' } });
    fireEvent.click(await within(dialog).findByRole('button', { name: /Lotus Pharmacy/ }));
    fireEvent.click(within(dialog).getByRole('checkbox', { name: /Prescriptions/ }));
    fireEvent.click(within(dialog).getByRole('button', { name: 'Share' }));
    expect(await screen.findByText('Your record is now shared with Lotus Pharmacy.')).toBeInTheDocument();
  });
});

describe('AccessLogPage', () => {
  it('says who did what and what allowed it', async () => {
    const { container } = show(<AccessLogPage />, [accessLogMock()]);
    expect(await screen.findByText('Dispensed a prescription')).toBeInTheDocument();
    expect(screen.getByText('Prescription code you showed')).toBeInTheDocument();
    expect(screen.getByText('Viewed allergies')).toBeInTheDocument();
    expect(screen.queryByText('More')).not.toBeInTheDocument();
    await noAxeViolations(container);
  });

  it('words a scan of the emergency card, by someone not signed in', async () => {
    show(<AccessLogPage />, [accessLogMock([entry('log-card', { action: 'read', entityType: 'emergency_card', section: null, basis: null, actorName: null, actorRole: null })])]);
    expect(await screen.findByText('Someone who scanned your card')).toBeInTheDocument();
    expect(screen.getByText('Opened your emergency card')).toBeInTheDocument();
    expect(screen.getByText('Your emergency card')).toBeInTheDocument();
  });

  it('calls out emergency access', async () => {
    show(<AccessLogPage />, [accessLogMock([breakGlassEntry(), ...saraAccessLog()])]);
    expect(await screen.findByText(/Dr Nour Ibrahim used emergency access/)).toBeInTheDocument();
  });
});

describe('PrescriptionsPage', () => {
  it('puts the pharmacy code of what is still to collect first', async () => {
    const { container } = show(<PrescriptionsPage />, [recordMock(), remindersMock([])]);
    const current = await screen.findByRole('region', { name: 'Ready to collect' });
    expect(within(current).getByText('RX-121B-R427-SBNY')).toBeInTheDocument();
    const past = screen.getByRole('region', { name: 'Past prescriptions' });
    expect(within(past).queryByText('RX-7Q2M-K9TD-AA41')).not.toBeInTheDocument();
    expect(within(past).getByText('1 of 1 collected')).toBeInTheDocument();
    await noAxeViolations(container);
  });
});

describe('NotificationsPage', () => {
  it('marks what it shows as read, and keeps it marked new while open', async () => {
    startSession(authPayload('patient'));
    const created = new Date().toISOString();
    const n = (id: string, title: string, readAt: string | null) => ({ __typename: 'Notification', id, type: 'prescription', title, body: 'Show its code at any pharmacy.', data: { prescriptionId: 'rx' }, readAt, createdAt: created });
    let marked: string[] = [];
    const { container } = render(
      <MockedProvider
        mocks={[
          { request: { query: MyNotificationsQuery }, result: { data: { myNotifications: [n('n1', 'New prescription', null), n('n2', 'Prescription dispensed', created)] } } },
          {
            request: { query: MarkNotificationsReadMutation, variables: (v: { ids: string[] }) => ((marked = v.ids), true) },
            result: { data: { markNotificationsRead: 1 } },
          },
          { request: { query: UnreadNotificationsQuery }, result: { data: { myNotifications: [] } } },
        ]}
      >
        <MemoryRouter>
          <AuthProvider>
            <main>
              <NotificationsPage />
            </main>
          </AuthProvider>
        </MemoryRouter>
      </MockedProvider>,
    );
    const link = await screen.findByRole('link', { name: 'New prescription' });
    expect(link).toHaveAttribute('href', '/patient/prescriptions');
    await waitFor(() => expect(marked).toEqual(['n1']));
    expect(screen.getAllByText('New')).toHaveLength(1);
    await noAxeViolations(container);
  });
});

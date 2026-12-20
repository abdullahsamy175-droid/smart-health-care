import type { MockLink } from '@apollo/client/testing';
import { MockedProvider } from '@apollo/client/testing/react';
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import axe from 'axe-core';
import type { ReactNode } from 'react';
import { MemoryRouter } from 'react-router';
import { afterEach, describe, expect, it } from 'vitest';
import { CancelMyAppointmentMutation, RequestAppointmentMutation } from '../../appointments/documents';
import { createCache } from '../../lib/apollo';
import { DirectoryQuery } from '../../patient/documents';
import { CreateEmergencyCardMutation, EmergencyCardScanQuery, RevokeEmergencyCardMutation } from '../../patient/emergency';
import { SetReminderMutation, StopReminderMutation, suggestTimes } from '../../patient/reminders';
import { resetSession } from '../../test/auth';
import { appointmentsMock, emergencyCardMock, recordMock, remindersMock, saraAppointment, saraReminder, SARA_CARD_TOKEN } from '../../test/patient';
import { EmergencyCardViewPage } from '../EmergencyCardViewPage';
import { AppointmentsPage } from './AppointmentsPage';
import { EmergencyCardPage } from './EmergencyCardPage';
import { PrescriptionsPage } from './PrescriptionsPage';

function show(page: ReactNode, mocks: MockLink.MockedResponse[], path = '/', ownLayout = false) {
  return render(
    <MockedProvider mocks={mocks} cache={createCache()}>
      <MemoryRouter initialEntries={[path]}>
        {ownLayout ? page : <main>{page}</main>}
      </MemoryRouter>
    </MockedProvider>,
  );
}

async function noAxeViolations(container: HTMLElement) {
  const result = await axe.run(container, { rules: { 'color-contrast': { enabled: false } } });
  expect(result.violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target.join(' ')).join(', ')}`)).toEqual([]);
}

afterEach(() => {
  resetSession();
  window.location.hash = '';
});

const ALL_FIELDS = ['name_age', 'blood_type', 'allergies', 'conditions', 'emergency_contact'];
const card = (shows = ALL_FIELDS) => ({ __typename: 'EmergencyCard', id: 'card-sara', shows, createdAt: new Date().toISOString(), lastUsedAt: null, token: SARA_CARD_TOKEN });

describe('EmergencyCardPage', () => {
  it('previews the card before it is turned on, and needs at least one thing on it', async () => {
    const { container } = show(<EmergencyCardPage />, [emergencyCardMock(false), { request: { query: CreateEmergencyCardMutation, variables: { shows: ['allergies', 'emergency_contact'] } }, result: { data: { createEmergencyCard: card(['allergies', 'emergency_contact']) } } }, emergencyCardMock(true, ['allergies', 'emergency_contact'])], '/patient/emergency-card');
    expect(await screen.findByRole('heading', { name: 'Your emergency card is off' })).toBeInTheDocument();
    // It sits in the Sharing section, next to who it's shared with and who viewed it.
    expect(screen.getByRole('navigation', { name: 'Sharing pages' })).toBeInTheDocument();
    const preview = screen.getByRole('region', { name: 'What someone who scans it sees' });
    expect(within(preview).getByText('Amoxicillin')).toBeInTheDocument();
    expect(within(preview).getByText('Severe')).toBeInTheDocument();
    expect(within(preview).getByText('Nothing recorded')).toBeInTheDocument(); // Sara's blood type is unknown
    expect(within(preview).getByText('Ali Mahmoud')).toBeInTheDocument();
    expect(within(preview).queryByRole('link', { name: 'Call Ali Mahmoud' })).not.toBeInTheDocument(); // no phone number recorded
    await noAxeViolations(container);

    for (const label of ['Your name, age and sex', 'Blood type', 'Allergies', 'Long-term conditions', 'Emergency contact']) fireEvent.click(screen.getByLabelText(label));
    fireEvent.click(screen.getByRole('button', { name: 'Turn on emergency card' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('Choose at least one thing for the card to show.');

    fireEvent.click(screen.getByLabelText('Allergies'));
    fireEvent.click(screen.getByLabelText('Emergency contact'));
    expect(within(preview).queryByText('Asthma')).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Turn on emergency card' }));
    expect(await screen.findByText('Your emergency card is on. Print it or save the QR code.')).toBeInTheDocument();
    expect(screen.getByRole('img', { name: 'QR code for your emergency card' })).toBeInTheDocument();
  });

  it('turns the card off after a warning', async () => {
    show(<EmergencyCardPage />, [emergencyCardMock(true), { request: { query: RevokeEmergencyCardMutation }, result: { data: { revokeEmergencyCard: true } } }, emergencyCardMock(false)]);
    expect(await screen.findByRole('img', { name: 'QR code for your emergency card' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Save changes' })).toBeDisabled(); // nothing changed yet
    fireEvent.click(screen.getByRole('button', { name: 'Turn off' }));
    const dialog = await screen.findByRole('dialog', { name: 'Turn off your emergency card?' });
    fireEvent.click(within(dialog).getByRole('button', { name: 'Turn off' }));
    expect(await screen.findByText('Your emergency card is off. The QR code no longer works.')).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'Your emergency card is off' })).toBeInTheDocument();
  });
});

describe('EmergencyCardViewPage', () => {
  const scan = (emergencyCard: unknown): MockLink.MockedResponse => ({ request: { query: EmergencyCardScanQuery, variables: { token: SARA_CARD_TOKEN } }, result: { data: { emergencyCard } } });

  it('shows what the patient chose, allergies first, with a button to call their contact when there is a number', async () => {
    window.location.hash = SARA_CARD_TOKEN;
    const view = {
      __typename: 'EmergencyCardView',
      shows: ALL_FIELDS,
      firstName: 'Sara',
      lastName: 'Ali',
      age: 36,
      gender: 'female',
      bloodType: null,
      allergies: [
        { __typename: 'EmergencyCardAllergy', name: 'Amoxicillin', severity: 'severe', reaction: 'Hives and lip swelling (2019)' },
        { __typename: 'EmergencyCardAllergy', name: 'House dust mite', severity: 'mild', reaction: 'Sneezing' },
      ],
      conditions: [{ __typename: 'EmergencyCardCondition', name: 'Asthma', icd10Code: 'J45.40' }],
      // Sara's seeded contact has no number; this one has a made-up one to show the call button.
      emergencyContact: { __typename: 'EmergencyContact', name: 'Ali Mahmoud', phone: '+20 100 000 0000', relation: 'Father' },
    };
    const { container } = show(<EmergencyCardViewPage />, [scan(view)], '/emergency', true);
    expect(await screen.findByRole('heading', { level: 1, name: 'Emergency medical information' })).toBeInTheDocument();
    expect(screen.getByRole('heading', { level: 2, name: 'Sara Ali' })).toBeInTheDocument();
    expect(screen.getByText('36 years · Female')).toBeInTheDocument();
    const headings = screen.getAllByRole('heading', { level: 2 }).map((h) => h.textContent);
    expect(headings).toEqual(['Sara Ali', 'Allergies', 'Blood type', 'Long-term conditions', 'Emergency contact']);
    expect(screen.getByText('Reaction: Hives and lip swelling (2019)')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Call Ali Mahmoud' })).toHaveAttribute('href', 'tel:+201000000000');
    await noAxeViolations(container);
  });

  it('says plainly when the card is no longer valid, or the link is broken', async () => {
    window.location.hash = SARA_CARD_TOKEN;
    show(<EmergencyCardViewPage />, [scan(null)], '/emergency', true);
    expect(await screen.findByRole('heading', { name: 'This card isn’t valid' })).toBeInTheDocument();
    window.location.hash = 'nonsense';
    show(<EmergencyCardViewPage />, [], '/emergency', true);
    expect(screen.getAllByRole('heading', { name: 'This card isn’t valid' })).toHaveLength(2);
  });
});

describe('AppointmentsPage', () => {
  it('lists the request waiting for a reply and cancels it after asking', async () => {
    const cancelled = saraAppointment({ status: 'cancelled', cancelledByPatient: true });
    const { container } = show(<AppointmentsPage />, [
      appointmentsMock(),
      { request: { query: CancelMyAppointmentMutation, variables: { id: 'appt-sara' } }, result: { data: { cancelMyAppointment: cancelled } } },
      appointmentsMock([cancelled]),
    ]);
    const upcoming = await screen.findByRole('region', { name: 'Upcoming' });
    const item = within(upcoming).getByRole('article');
    expect(within(item).getByText('Waiting for a reply')).toBeInTheDocument();
    expect(within(item).getByText('Nile Valley General Hospital')).toBeInTheDocument();
    expect(within(item).getByText('Reason: Follow-up on palpitations and blood test results')).toBeInTheDocument();
    await noAxeViolations(container);

    fireEvent.click(within(item).getByRole('button', { name: 'Cancel appointment' }));
    const dialog = await screen.findByRole('dialog', { name: 'Cancel this appointment?' });
    fireEvent.click(within(dialog).getByRole('button', { name: 'Cancel appointment' }));
    expect(await screen.findByText('Your appointment was cancelled.')).toBeInTheDocument();
    const past = screen.getByRole('region', { name: 'Past' });
    expect(within(past).getByText('Cancelled by you')).toBeInTheDocument();
  });

  it('shows the clinic’s note when it moved the time', async () => {
    show(<AppointmentsPage />, [appointmentsMock([saraAppointment({ status: 'confirmed', start: saraAppointment().start.replace(/T\d\d/, (h) => h), requestedStart: new Date(Date.now() + 86_400_000).toISOString(), responseNote: 'Dr Karim isn’t in that morning.' })])]);
    expect(await screen.findByText('From the clinic: Dr Karim isn’t in that morning.')).toBeInTheDocument();
    expect(screen.getByText(/^You asked for /)).toBeInTheDocument();
    expect(screen.getByText('Confirmed')).toBeInTheDocument();
  });

  it('asks for a doctor, a time and a reason, then sends the request', async () => {
    const doctors = { __typename: 'Doctor', id: 'doctor-karim', fullName: 'Dr Karim Fathy', specialty: 'Cardiology', hospitals: [{ __typename: 'Hospital', id: 'hospital-nile', name: 'Nile Valley General Hospital' }] };
    const date = (() => {
      const d = new Date(Date.now() + 3 * 86_400_000);
      return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
    })();
    const start = new Date(`${date}T10:00`).toISOString();
    show(<AppointmentsPage />, [
      appointmentsMock([]),
      { request: { query: DirectoryQuery, variables: { search: 'karim', doctors: true, hospitals: false, pharmacies: false } }, result: { data: { doctors: [doctors] } } },
      {
        request: { query: RequestAppointmentMutation, variables: { input: { doctorId: 'doctor-karim', hospitalId: 'hospital-nile', start, reason: 'Palpitations' } } },
        result: { data: { requestAppointment: saraAppointment({ start, requestedStart: start, reason: 'Palpitations' }) } },
      },
      appointmentsMock([saraAppointment({ start, requestedStart: start, reason: 'Palpitations' })]),
    ]);
    fireEvent.click(await screen.findByRole('button', { name: 'Ask for an appointment' }));
    const dialog = await screen.findByRole('dialog', { name: 'Ask for an appointment' });
    fireEvent.click(within(dialog).getByRole('button', { name: 'Send request' }));
    expect(await within(dialog).findByText('Choose a doctor.')).toBeInTheDocument();
    expect(within(dialog).getByText('Choose a date and time.')).toBeInTheDocument();
    expect(within(dialog).getByText('Say briefly why you’d like to come.')).toBeInTheDocument();

    fireEvent.change(within(dialog).getByLabelText(/^Find a doctor/), { target: { value: 'karim' } });
    fireEvent.click(await within(dialog).findByRole('button', { name: /Dr Karim Fathy/ }, { timeout: 2000 }));
    expect(within(dialog).getByLabelText('Where')).toHaveValue('hospital-nile');
    fireEvent.change(within(dialog).getByLabelText(/^Date/), { target: { value: date } });
    fireEvent.change(within(dialog).getByLabelText(/^Reason for the visit/), { target: { value: 'Palpitations' } });
    fireEvent.click(within(dialog).getByRole('button', { name: 'Send request' }));
    expect(await screen.findByText('Your request was sent to Dr Karim Fathy. You’ll get a notification when they reply.')).toBeInTheDocument();
    await waitFor(() => expect(screen.getByText('Reason: Palpitations')).toBeInTheDocument());
  });
});

describe('PrescriptionsPage reminders', () => {
  it('shows the times set for a medicine and stops them', async () => {
    const { container } = show(<PrescriptionsPage />, [
      recordMock(),
      remindersMock(),
      { request: { query: StopReminderMutation, variables: { id: 'reminder-para' } }, result: { data: { stopReminder: true } } },
      remindersMock([]),
    ]);
    expect(await screen.findByText('Reminders at 06:00, 14:00, 22:00')).toBeInTheDocument();
    // The inhaler's prescription has expired: no new reminders for it.
    expect(screen.queryByRole('button', { name: 'Remind me to take Salbutamol' })).not.toBeInTheDocument();
    await noAxeViolations(container);
    fireEvent.click(screen.getByRole('button', { name: 'Stop reminders for Paracetamol' }));
    expect(await screen.findByText('Reminders for Paracetamol stopped.')).toBeInTheDocument();
    expect(await screen.findByRole('button', { name: 'Remind me to take Paracetamol' })).toBeInTheDocument();
  });

  it('suggests times from how often to take it, and saves the ones chosen', async () => {
    show(<PrescriptionsPage />, [
      recordMock(),
      remindersMock([]),
      {
        request: { query: SetReminderMutation, variables: { input: { prescriptionItemId: 'item-para', times: ['06:00', '14:00', '21:30'], timeZone: Intl.DateTimeFormat().resolvedOptions().timeZone } } },
        result: { data: { setReminder: { ...saraReminder, times: ['06:00', '14:00', '21:30'] } } },
      },
      remindersMock([{ ...saraReminder, times: ['06:00', '14:00', '21:30'] }]),
    ]);
    fireEvent.click(await screen.findByRole('button', { name: 'Remind me to take Paracetamol' }));
    const dialog = await screen.findByRole('dialog', { name: 'Reminders for Paracetamol' });
    expect(within(dialog).getByLabelText('Time 1')).toHaveValue('06:00');
    expect(within(dialog).getByLabelText('Time 3')).toHaveValue('22:00');
    fireEvent.change(within(dialog).getByLabelText('Time 3'), { target: { value: '21:30' } });
    fireEvent.click(within(dialog).getByRole('button', { name: 'Save reminders' }));
    expect(await screen.findByText('Reminders for Paracetamol set for 06:00, 14:00, 21:30.')).toBeInTheDocument();
    expect(await screen.findByText('Reminders at 06:00, 14:00, 21:30')).toBeInTheDocument();
  });
});

describe('suggestTimes', () => {
  it.each([
    ['once daily', ['08:00']],
    ['twice daily with meals', ['08:00', '20:00']],
    ['every 8 hours if fever', ['06:00', '14:00', '22:00']],
    ['every 12 hours', ['08:00', '20:00']],
    ['three times a day', ['08:00', '14:00', '20:00']],
    ['once daily at night', ['22:00']],
    ['when needed', ['08:00']],
  ])('%s', (frequency, times) => expect(suggestTimes(frequency)).toEqual(times));
});

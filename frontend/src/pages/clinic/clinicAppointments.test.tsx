import type { MockLink } from '@apollo/client/testing';
import { MockedProvider } from '@apollo/client/testing/react';
import { fireEvent, render, screen, within } from '@testing-library/react';
import axe from 'axe-core';
import { MemoryRouter } from 'react-router';
import { afterEach, describe, expect, it } from 'vitest';
import { ClinicAppointmentsQuery, ConfirmAppointmentMutation, DeclineAppointmentMutation } from '../../appointments/documents';
import { AuthProvider } from '../../auth/AuthProvider';
import { startSession } from '../../auth/session';
import type { Role } from '../../gql/graphql';
import { createCache } from '../../lib/apollo';
import { authPayload, resetSession } from '../../test/auth';
import { inDaysAt, saraAppointment } from '../../test/patient';
import { ClinicAppointmentsPage } from './ClinicAppointmentsPage';

/** As in the seed: Sara's request to Dr Karim, and Mahmoud's confirmed check-up, both at Nile Valley. */
const sara = saraAppointment();
const mahmoudStart = inDaysAt(2, 11, 30);
const mahmoud = saraAppointment({
  id: 'appt-mahmoud',
  status: 'confirmed',
  start: mahmoudStart,
  end: new Date(Date.parse(mahmoudStart) + 30 * 60_000).toISOString(),
  requestedStart: mahmoudStart,
  reason: 'Heart rhythm check after the fall',
  patientId: 'patient-mahmoud',
  patientName: 'Mahmoud Ibrahim',
  patientAge: 68,
});
const upcoming = (list: unknown[]): MockLink.MockedResponse => ({ request: { query: ClinicAppointmentsQuery, variables: { past: false } }, result: { data: { clinicAppointments: list } } });

function show(role: Role, mocks: MockLink.MockedResponse[]) {
  startSession(authPayload(role));
  return render(
    <MockedProvider mocks={mocks} cache={createCache()}>
      <MemoryRouter>
        <AuthProvider>
          <main>
            <ClinicAppointmentsPage />
          </main>
        </AuthProvider>
      </MemoryRouter>
    </MockedProvider>,
  );
}

afterEach(resetSession);

describe('ClinicAppointmentsPage', () => {
  it('shows requests waiting for a reply apart from what is booked, and confirms one', async () => {
    const confirmed = { ...sara, status: 'confirmed' };
    const { container } = show('doctor', [
      upcoming([sara, mahmoud]),
      { request: { query: ConfirmAppointmentMutation, variables: { id: 'appt-sara' } }, result: { data: { confirmAppointment: confirmed } } },
      upcoming([confirmed, mahmoud]),
    ]);
    const waiting = await screen.findByRole('region', { name: 'Waiting for a reply (1)' });
    expect(within(waiting).getByText('Reason: Follow-up on palpitations and blood test results')).toBeInTheDocument();
    expect(within(waiting).getByText('36 years', { exact: false })).toBeInTheDocument();
    const booked = screen.getByRole('region', { name: 'Booked (1)' });
    expect(within(booked).getByText(/Mahmoud Ibrahim/)).toBeInTheDocument();
    // The doctor's own list doesn't repeat their name on every appointment.
    expect(within(waiting).queryByText(/With Dr Karim Fathy/)).not.toBeInTheDocument();
    const axeResult = await axe.run(container, { rules: { 'color-contrast': { enabled: false } } });
    expect(axeResult.violations.map((v) => v.id)).toEqual([]);

    fireEvent.click(within(waiting).getByRole('button', { name: 'Confirm' }));
    expect(await screen.findByText(/^Confirmed for .+\. Sara Ali is told\.$/)).toBeInTheDocument();
    expect(await screen.findByRole('region', { name: 'Booked (2)' })).toBeInTheDocument();
  });

  it('needs a note for the patient to suggest another time or to decline', async () => {
    const declined = { ...sara, status: 'cancelled', cancelledByPatient: false, responseNote: 'Please see Dr Amal first.' };
    show('hospital_staff', [
      upcoming([sara, mahmoud]),
      { request: { query: DeclineAppointmentMutation, variables: { id: 'appt-sara', note: 'Please see Dr Amal first.' } }, result: { data: { declineAppointment: declined } } },
      upcoming([mahmoud]),
    ]);
    const waiting = await screen.findByRole('region', { name: 'Waiting for a reply (1)' });
    // The desk sees which doctor each appointment is with.
    expect(within(waiting).getByText(/With Dr Karim Fathy/)).toBeInTheDocument();

    fireEvent.click(within(waiting).getByRole('button', { name: 'Suggest another time' }));
    const move = await screen.findByRole('dialog', { name: 'Another time for Sara Ali' });
    fireEvent.click(within(move).getByRole('button', { name: 'Confirm' }));
    expect(await within(move).findByText('Write a note for the patient.')).toBeInTheDocument();
    fireEvent.click(within(move).getByRole('button', { name: 'Cancel' }));

    fireEvent.click(within(waiting).getByRole('button', { name: 'Decline' }));
    const decline = await screen.findByRole('dialog', { name: 'Decline Sara Ali’s request?' });
    fireEvent.change(within(decline).getByLabelText(/^Note for the patient/), { target: { value: 'Please see Dr Amal first.' } });
    fireEvent.click(within(decline).getByRole('button', { name: 'Decline' }));
    expect(await screen.findByText('Declined. Sara Ali is told.')).toBeInTheDocument();
    expect(await screen.findByRole('region', { name: 'Waiting for a reply (0)' })).toBeInTheDocument();
  });
});

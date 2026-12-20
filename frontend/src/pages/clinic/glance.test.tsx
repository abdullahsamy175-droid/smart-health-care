import type { MockLink } from '@apollo/client/testing';
import { MockedProvider } from '@apollo/client/testing/react';
import { render, screen } from '@testing-library/react';
import axe from 'axe-core';
import type { ReactNode } from 'react';
import { MemoryRouter } from 'react-router';
import { describe, expect, it } from 'vitest';
import { ClinicAppointmentsQuery } from '../../appointments/documents';
import { when } from '../../appointments/present';
import { createCache } from '../../lib/apollo';
import { appointmentsMock, inDaysAt, remindersMock, saraAppointment } from '../../test/patient';
import { PatientGlance } from '../patient/PatientGlance';
import { ClinicGlance } from './ClinicGlance';

function show(ui: ReactNode, mocks: MockLink.MockedResponse[]) {
  return render(
    <MockedProvider mocks={mocks} cache={createCache()}>
      <MemoryRouter>
        <main>{ui}</main>
      </MemoryRouter>
    </MockedProvider>,
  );
}

/** As in the seed: Sara's request to Dr Karim, and Mahmoud's confirmed check-up in 2 days. */
const mahmoudStart = inDaysAt(2, 11, 30);
const mahmoud = saraAppointment({
  id: 'appt-mahmoud',
  status: 'confirmed',
  start: mahmoudStart,
  end: new Date(Date.parse(mahmoudStart) + 30 * 60_000).toISOString(),
  requestedStart: mahmoudStart,
  patientId: 'patient-mahmoud',
  patientName: 'Mahmoud Ibrahim',
  patientAge: 68,
});
const clinicMock: MockLink.MockedResponse = { request: { query: ClinicAppointmentsQuery, variables: { past: false } }, result: { data: { clinicAppointments: [saraAppointment(), mahmoud] } } };

describe('ClinicGlance', () => {
  it('shows requests waiting, the next booking and how many patients share, each linking to its page', async () => {
    const { container } = show(<ClinicGlance sharingCount={55} sharingLabel="Patients sharing with you" sharingTo="#shared-heading" appointmentsPath="/doctor/appointments" />, [clinicMock]);
    const waiting = await screen.findByRole('link', { name: /^Waiting for your reply\s*1$/ });
    expect(waiting).toHaveAttribute('href', '/doctor/appointments');
    expect(screen.getByText(when(mahmoud as Parameters<typeof when>[0])).closest('a')).toHaveAttribute('href', '/doctor/appointments');
    expect(screen.getByText('Mahmoud Ibrahim').closest('a')).toBe(screen.getByText(when(mahmoud as Parameters<typeof when>[0])).closest('a'));
    expect(screen.getByRole('link', { name: /^Patients sharing with you\s*55$/ })).toHaveAttribute('href', '#shared-heading');
    expect((await axe.run(container)).violations).toEqual([]);
  });

  it('stays out of the way when the appointments can’t load', async () => {
    const failing: MockLink.MockedResponse = { request: clinicMock.request, error: new Error('Network down') };
    const { container } = show(<ClinicGlance sharingCount={2} sharingLabel="Patients sharing with you" sharingTo="#shared-heading" appointmentsPath="/doctor/appointments" />, [failing]);
    await new Promise((r) => setTimeout(r, 50));
    expect(container.querySelector('section')).toBeNull();
  });
});

describe('PatientGlance', () => {
  it('shows a request as waiting for the doctor, prescriptions to collect, and reminders', async () => {
    const { container } = show(<PatientGlance prescriptions={[{ status: 'issued' }, { status: 'dispensed' }]} />, [appointmentsMock(), remindersMock()]);
    expect(await screen.findByText('Asked for; waiting for Dr Karim Fathy’s reply')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: /^Ready to collect\s*1\s*Show the code at any pharmacy$/ })).toHaveAttribute('href', '/patient/prescriptions');
    expect(screen.getByRole('link', { name: /^Medicine reminders\s*1 medicine$/ })).toBeInTheDocument();
    expect((await axe.run(container)).violations).toEqual([]);
  });

  it('offers to ask for an appointment when none is coming up', async () => {
    show(<PatientGlance prescriptions={[]} />, [appointmentsMock([]), remindersMock([])]);
    expect(await screen.findByRole('link', { name: /^Next appointment\s*None booked\s*Ask for one$/ })).toHaveAttribute('href', '/patient/appointments');
    expect(screen.getByRole('link', { name: /^Medicine reminders\s*None set$/ })).toBeInTheDocument();
  });
});

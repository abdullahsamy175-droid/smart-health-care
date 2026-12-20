import type { MockLink } from '@apollo/client/testing';
import { MockedProvider } from '@apollo/client/testing/react';
import { fireEvent, render, screen, within } from '@testing-library/react';
import axe from 'axe-core';
import { MemoryRouter, Route, Routes } from 'react-router';
import { afterEach, describe, expect, it } from 'vitest';
import { AddDiagnosisMutation, BreakGlassMutation, CreatePrescriptionMutation, MedicationsQuery, MyEmergencyAccessesQuery } from '../../doctor/documents';
import { createCache } from '../../lib/apollo';
import { resetSession } from '../../test/auth';
import {
  accessMock,
  findMock,
  MAHMOUD,
  MAHMOUD_NID,
  recordMockFor,
  SARA,
  SARA_NID,
  SARA_SECTIONS,
  saraForKarim,
  sharedWithKarimMock,
  YOUSSEF,
  YOUSSEF_SECTIONS,
  youssefForKarim,
} from '../../test/doctor';
import { EmergencyPage } from './EmergencyPage';
import { PatientRecordPage } from './PatientRecordPage';
import { PatientsPage } from './PatientsPage';
import { PrescribePage } from './PrescribePage';

/** The doctor's pages at their real paths, so links and redirects between them work. */
function show(path: string, mocks: MockLink.MockedResponse[]) {
  return render(
    <MockedProvider mocks={mocks} cache={createCache()}>
      <MemoryRouter initialEntries={[path]}>
        <main>
          <Routes>
            <Route path="/doctor" element={<PatientsPage />} />
            <Route path="/doctor/emergency" element={<EmergencyPage />} />
            <Route path="/doctor/patients/:patientId" element={<PatientRecordPage />} />
            <Route path="/doctor/patients/:patientId/prescribe" element={<PrescribePage />} />
          </Routes>
        </main>
      </MemoryRouter>
    </MockedProvider>,
  );
}

async function noAxeViolations(container: HTMLElement) {
  const result = await axe.run(container, { rules: { 'color-contrast': { enabled: false } } });
  expect(result.violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target.join(' ')).join(', ')}`)).toEqual([]);
}

const saraRecordMock = () => recordMockFor(SARA, SARA_SECTIONS, saraForKarim());
const inAnHour = () => new Date(Date.now() + 60 * 60_000).toISOString();

afterEach(resetSession);

describe('PatientsPage', () => {
  it('lists who shares with the doctor and finds a patient by National ID', async () => {
    const { container } = show('/doctor', [sharedWithKarimMock(), findMock(SARA_NID, 'sara')]);
    expect(await screen.findByRole('link', { name: 'Open record of Youssef Adel' })).toHaveAttribute('href', `/doctor/patients/${YOUSSEF}`);

    // Typed with spaces, as read off the card.
    fireEvent.change(screen.getByLabelText(/^National ID/), { target: { value: '2900 3140 1901 27' } });
    fireEvent.click(screen.getByRole('button', { name: 'Find' }));
    expect(await screen.findByText(/You can see: Personal details, Visits/)).toBeInTheDocument();
    expect(screen.getAllByRole('link', { name: 'Open record of Sara Ali' })[0]).toHaveAttribute('href', `/doctor/patients/${SARA}`);
    await noAxeViolations(container);
  });

  it('checks the ID before searching, and says when nobody has it', async () => {
    show('/doctor', [sharedWithKarimMock(), findMock('29003140190135', 'none')]);
    fireEvent.change(await screen.findByLabelText(/^National ID/), { target: { value: '2900314' } });
    fireEvent.click(screen.getByRole('button', { name: 'Find' }));
    expect(await screen.findByText('A National ID is 14 digits.')).toBeInTheDocument();

    fireEvent.change(screen.getByLabelText(/^National ID/), { target: { value: '29003140190135' } });
    fireEvent.click(screen.getByRole('button', { name: 'Find' }));
    expect(await screen.findByText('No patient with this National ID')).toBeInTheDocument();
  });

  it('offers emergency access when the patient shares nothing, and asks for a real reason', async () => {
    const reason = 'Brought in unconscious after a fall; on warfarin.';
    show('/doctor', [
      sharedWithKarimMock(),
      findMock(MAHMOUD_NID, 'mahmoud'),
      { request: { query: BreakGlassMutation, variables: { patientId: MAHMOUD, reason, durationMinutes: 30 } }, result: { data: { breakGlass: { __typename: 'EmergencyAccess', id: 'bg-1', patientId: MAHMOUD, expiresAt: inAnHour() } } } },
      accessMock(MAHMOUD, [], null),
    ]);
    fireEvent.change(await screen.findByLabelText(/^National ID/), { target: { value: MAHMOUD_NID } });
    fireEvent.click(screen.getByRole('button', { name: 'Find' }));
    expect(await screen.findByText('You don’t have access to this patient’s record')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Emergency access' }));
    const dialog = await screen.findByRole('dialog', { name: 'Open this record in an emergency?' });
    expect(within(dialog).getByText('Patient with National ID ending 0417')).toBeInTheDocument();
    fireEvent.change(within(dialog).getByLabelText(/What is the emergency/), { target: { value: 'urgent' } });
    fireEvent.click(within(dialog).getByRole('button', { name: 'Open record' }));
    expect(await within(dialog).findByText('Describe the emergency in at least 10 characters.')).toBeInTheDocument();

    fireEvent.change(within(dialog).getByLabelText(/What is the emergency/), { target: { value: reason } });
    fireEvent.change(within(dialog).getByLabelText('For how long'), { target: { value: '30' } });
    fireEvent.click(within(dialog).getByRole('button', { name: 'Open record' }));
    // The record page opens (here with nothing readable, as the mock returns).
    expect(await screen.findByText('You no longer have access to this record')).toBeInTheDocument();
  });
});

describe('PatientRecordPage', () => {
  it('shows the identity band, critical facts and the doctor’s own actions only where they apply', async () => {
    const { container } = show(`/doctor/patients/${SARA}`, [accessMock(SARA, SARA_SECTIONS), saraRecordMock()]);
    expect(await screen.findByRole('heading', { level: 2, name: 'Sara Ali' })).toBeInTheDocument();
    expect(screen.getByText('Severe allergy: Amoxicillin')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Record a visit' })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Write a prescription' })).toHaveAttribute('href', `/doctor/patients/${SARA}/prescribe`);

    // Dr Amal's diagnosis: Dr Karim can read it but not change it.
    fireEvent.click(screen.getByRole('tab', { name: 'Diagnoses' }));
    expect(await screen.findByText('Moderate persistent asthma')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Change the status/ })).not.toBeInTheDocument();

    // His own paracetamol, not yet collected, can be cancelled; Dr Amal's inhaler can't.
    fireEvent.click(screen.getByRole('tab', { name: 'Prescriptions' }));
    expect(await screen.findByRole('button', { name: 'Cancel the prescription for Paracetamol' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Cancel the prescription for Salbutamol' })).not.toBeInTheDocument();
    await noAxeViolations(container);
  });

  it('marks what the patient hasn’t shared and asks only for the rest', async () => {
    show(`/doctor/patients/${YOUSSEF}`, [accessMock(YOUSSEF, YOUSSEF_SECTIONS), recordMockFor(YOUSSEF, YOUSSEF_SECTIONS, youssefForKarim())]);
    expect(await screen.findByRole('heading', { level: 2, name: 'Youssef Adel' })).toBeInTheDocument();
    expect(screen.getByText(/Not shared: Files/)).toBeInTheDocument();
    // The history says it is missing what isn't shared.
    expect(screen.getByText('Not included because they aren’t shared: Files.')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('tab', { name: /Files/ }));
    expect(await screen.findByText('Files not shared with you')).toBeInTheDocument();
  });

  it('says plainly when the doctor is in under emergency access', async () => {
    show(`/doctor/patients/${SARA}`, [accessMock(SARA, SARA_SECTIONS, inAnHour()), saraRecordMock()]);
    expect(await screen.findByText(/^Emergency access until/)).toBeInTheDocument();
    expect(screen.getByText(/an administrator will review why you opened it/)).toBeInTheDocument();
  });

  it('adds a diagnosis after checking the ICD-10 code', async () => {
    show(`/doctor/patients/${SARA}`, [
      accessMock(SARA, SARA_SECTIONS),
      saraRecordMock(),
      {
        request: {
          query: AddDiagnosisMutation,
          variables: { input: { patientId: SARA, description: 'Exercise-induced bronchospasm', icd10Code: 'J45.990', status: 'provisional', encounterId: 'enc-karim', notes: null } },
        },
        result: {
          data: {
            addDiagnosis: { __typename: 'Diagnosis', id: 'dx-new', encounterId: 'enc-karim', description: 'Exercise-induced bronchospasm', icd10Code: 'J45.990', status: 'provisional', diagnosedAt: new Date().toISOString(), doctorName: 'Dr Karim Fathy', notes: null, mine: true },
          },
        },
      },
      saraRecordMock(),
    ]);
    fireEvent.click(await screen.findByRole('button', { name: 'Add a diagnosis' }));
    const dialog = await screen.findByRole('dialog', { name: 'Add a diagnosis' });
    fireEvent.change(within(dialog).getByLabelText(/^Diagnosis/), { target: { value: 'Exercise-induced bronchospasm' } });
    fireEvent.change(within(dialog).getByLabelText(/^ICD-10 code/), { target: { value: 'asthma' } });
    fireEvent.click(within(dialog).getByRole('button', { name: 'Add diagnosis' }));
    expect(await within(dialog).findByText(/An ICD-10 code is a letter and two digits/)).toBeInTheDocument();

    fireEvent.change(within(dialog).getByLabelText(/^ICD-10 code/), { target: { value: 'j45.990' } });
    fireEvent.click(within(dialog).getByRole('button', { name: 'Add diagnosis' }));
    expect(await screen.findByText('Diagnosis added.')).toBeInTheDocument();
  });
});

describe('PrescribePage', () => {
  const amoxicillin = { __typename: 'Medication', id: 'med-amoxicillin', genericName: 'Amoxicillin', brandName: null, form: 'capsule', strength: '500 mg' };
  const findings = [{ type: 'drug_allergy', severity: 'contraindicated', medicationId: 'med-amoxicillin', medication: 'Amoxicillin', message: 'The patient has a recorded severe allergy to Amoxicillin.' }];
  const issued = {
    ...saraForKarim().prescriptions[0],
    id: 'rx-new',
    publicCode: 'RX-4M7K-2QXD-9HTW',
    mine: true,
  };

  it('warns about a recorded allergy, stops on the server’s safety check, and issues with a reason', async () => {
    const { container } = show(`/doctor/patients/${SARA}/prescribe`, [
      accessMock(SARA, SARA_SECTIONS),
      saraRecordMock(),
      { request: { query: MedicationsQuery, variables: { search: 'amox' } }, result: { data: { medications: [amoxicillin] } } },
      {
        request: { query: CreatePrescriptionMutation, variables: (v: { input: { overrideReason?: string | null } }) => !v.input.overrideReason },
        result: { errors: [{ message: 'This prescription has a serious safety warning.', extensions: { code: 'INTERACTION_WARNING', highestSeverity: 'contraindicated', findings } }] },
      },
      {
        request: { query: CreatePrescriptionMutation, variables: (v: { input: { overrideReason?: string | null } }) => v.input.overrideReason === 'Desensitised in hospital; supervised first dose.' },
        result: { data: { createPrescription: { __typename: 'CreatePrescriptionResult', prescription: issued, warnings: [] } } },
      },
      // Refreshed after issuing, then read again by the record page.
      saraRecordMock(),
      accessMock(SARA, SARA_SECTIONS),
      saraRecordMock(),
    ]);

    expect(await screen.findByRole('heading', { name: 'New prescription' })).toBeInTheDocument();
    expect(screen.getByText('Severe allergy: Amoxicillin')).toBeInTheDocument();

    // Nothing chosen yet: every required field says what it needs.
    fireEvent.click(screen.getByRole('button', { name: 'Issue prescription' }));
    expect(await screen.findByText('Choose a medicine.')).toBeInTheDocument();
    expect(screen.getByText('Enter the dose.')).toBeInTheDocument();

    fireEvent.change(screen.getByLabelText(/^Find a medicine/), { target: { value: 'amox' } });
    fireEvent.click(await screen.findByRole('button', { name: 'Amoxicillin 500 mg · capsule' }));
    expect(await screen.findByText('Recorded severe allergy to Amoxicillin.')).toBeInTheDocument();
    expect(screen.getByLabelText(/^Route/)).toHaveValue('oral');

    fireEvent.change(screen.getByLabelText(/^Dose/), { target: { value: '1 capsule' } });
    fireEvent.change(screen.getByLabelText(/^How often/), { target: { value: 'every 8 hours' } });
    fireEvent.change(screen.getByLabelText(/^Quantity to dispense/), { target: { value: '21' } });
    fireEvent.click(screen.getByRole('button', { name: 'Issue prescription' }));

    expect(await screen.findByText('Serious safety warning')).toBeInTheDocument();
    expect(screen.getByText('The patient has a recorded severe allergy to Amoxicillin.')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Prescribe anyway' }));
    expect(await screen.findByText('Give your clinical reason to continue.')).toBeInTheDocument();
    await noAxeViolations(container);

    fireEvent.change(screen.getByLabelText(/^Clinical reason/), { target: { value: 'Desensitised in hospital; supervised first dose.' } });
    fireEvent.click(screen.getByRole('button', { name: 'Prescribe anyway' }));
    expect(await screen.findByText('Prescription issued: RX-4M7K-2QXD-9HTW')).toBeInTheDocument();
  });
});

describe('EmergencyPage', () => {
  it('lists the doctor’s own emergency accesses with their review', async () => {
    const { container } = show('/doctor/emergency', [
      {
        request: { query: MyEmergencyAccessesQuery },
        result: {
          data: {
            myEmergencyAccesses: [
              {
                __typename: 'MyEmergencyAccess',
                id: 'bg-1',
                patientId: MAHMOUD,
                patientName: null,
                reason: 'Brought in unconscious after a fall; need anticoagulant history before CT and possible surgery.',
                startedAt: new Date(Date.now() - 3 * 3600_000).toISOString(),
                expiresAt: new Date(Date.now() - 2 * 3600_000).toISOString(),
                active: false,
                reviewedAt: new Date().toISOString(),
                reviewOutcome: 'justified: Unconscious patient on anticoagulants; access appropriate.',
              },
            ],
          },
        },
      },
    ]);
    expect(await screen.findByText('Justified')).toBeInTheDocument();
    expect(screen.getByText('Unconscious patient on anticoagulants; access appropriate.')).toBeInTheDocument();
    expect(screen.getByText('Not visible after access ends')).toBeInTheDocument();
    await noAxeViolations(container);
  });
});

import type { MockLink } from '@apollo/client/testing';
import { MockedProvider } from '@apollo/client/testing/react';
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import axe from 'axe-core';
import type { ReactNode } from 'react';
import { MemoryRouter, Route, Routes, useLocation } from 'react-router';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { nationalIdInfo } from '../../auth/validation';
import { createCache } from '../../lib/apollo';
import { uploadProblem } from '../../lib/upload';
import { findMock, MAHMOUD_NID, SARA, SARA_NID } from '../../test/doctor';
import { resetSession } from '../../test/auth';
import {
  emptyLabOrdersMock,
  labOrdersMock,
  myHospitalMock,
  NEW_NID,
  NEW_PATIENT,
  nileDoctorsMock,
  recordResultsMock,
  registerMock,
  saraAccessMock,
  saraForStaff,
  saraRecordMock,
} from '../../test/hospital';
import { IntakePage } from './IntakePage';
import { LabQueuePage } from './LabQueuePage';
import { LabResultsPage } from './LabResultsPage';
import { StaffRecordPage } from './StaffRecordPage';

/** Where a page sent the user, and the notice it handed over. */
function Landed() {
  const location = useLocation();
  return (
    <p>
      Landed on {location.pathname}: {(location.state as { notice?: string } | null)?.notice}
    </p>
  );
}

function showAt(path: string, routes: Record<string, ReactNode>, mocks: MockLink.MockedResponse[], state?: unknown) {
  return render(
    <MockedProvider mocks={[myHospitalMock(), ...mocks]} cache={createCache()}>
      <MemoryRouter initialEntries={[{ pathname: path.split('?')[0]!, search: path.includes('?') ? `?${path.split('?')[1]}` : '', state }]}>
        <main>
          <Routes>
            {Object.entries(routes).map(([p, el]) => (
              <Route key={p} path={p} element={el} />
            ))}
            <Route path="*" element={<Landed />} />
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

const pdf = (name = 'report.pdf') => new File(['%PDF-1.4 synthetic'], name, { type: 'application/pdf' });

function search(nationalId: string) {
  fireEvent.change(screen.getByLabelText(/^National ID/), { target: { value: nationalId } });
  fireEvent.click(screen.getByRole('button', { name: 'Find' }));
}

afterEach(() => {
  resetSession();
  vi.restoreAllMocks();
});

describe('helpers', () => {
  it('reads birth date and sex from a National ID, and checks files before upload', () => {
    expect(nationalIdInfo(NEW_NID)).toEqual({ birthDate: '1988-07-21', gender: 'female' });
    expect(nationalIdInfo('3 0503 1401 12351')).toEqual({ birthDate: '2005-03-14', gender: 'male' });
    expect(uploadProblem(pdf())).toBeUndefined();
    expect(uploadProblem(new File(['x'], 'notes.docx', { type: 'application/msword' }))).toBe('fileType');
    expect(uploadProblem(new File([new Uint8Array(11 * 1024 * 1024)], 'scan.png', { type: 'image/png' }))).toBe('fileSize');
  });
});

describe('IntakePage', () => {
  it('registers someone not yet registered, with their in-person agreement', async () => {
    const { container } = showAt('/hospital', { '/hospital': <IntakePage /> }, [
      findMock(NEW_NID, 'none'),
      registerMock({
        nationalId: NEW_NID,
        firstName: 'Nadia',
        lastName: 'Fawzy',
        phone: '01000000950',
        bloodType: 'B+',
        governorate: 'Cairo',
        address: null,
        emergencyContactName: 'Karim Fawzy',
        emergencyContactPhone: null,
        emergencyContactRelation: 'Brother',
        consentAttested: true,
      }),
    ]);
    search('2880721 0195027');
    expect(await screen.findByText('Not registered yet')).toBeInTheDocument();
    const form = screen.getByRole('region', { name: 'Register the patient' });
    // Birth date and sex come from the ID itself.
    expect(within(form).getByText('Jul 21, 1988')).toBeInTheDocument();
    expect(within(form).getByText('Female')).toBeInTheDocument();
    expect(await screen.findByText(/Nile Valley General Hospital will be able to see and add/)).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Register patient' }));
    expect(screen.getByText('Enter the first name as it is on the ID card.')).toBeInTheDocument();
    expect(screen.getByText('Confirm that the patient agreed before registering them.')).toBeInTheDocument();
    expect(screen.getByLabelText('First name')).toHaveFocus();
    await noAxeViolations(container);

    fireEvent.change(screen.getByLabelText('First name'), { target: { value: 'Nadia' } });
    fireEvent.change(screen.getByLabelText('Last name'), { target: { value: ' Fawzy ' } });
    fireEvent.change(screen.getByLabelText(/^Mobile phone/), { target: { value: '010 0000 0950' } });
    fireEvent.change(screen.getByLabelText('Blood type'), { target: { value: 'B+' } });
    fireEvent.change(screen.getByLabelText(/^Governorate/), { target: { value: 'Cairo' } });
    fireEvent.change(screen.getByLabelText(/^Name/), { target: { value: 'Karim Fawzy' } });
    fireEvent.change(screen.getByLabelText(/^Relation to the patient/), { target: { value: 'Brother' } });
    fireEvent.click(screen.getByLabelText(/The patient agreed in person/));
    fireEvent.click(screen.getByRole('button', { name: 'Register patient' }));
    expect(await screen.findByText(`Landed on /hospital/patients/${NEW_PATIENT}: Nadia Fawzy is registered.`)).toBeInTheDocument();
  });

  it('opens the record of someone who shares it, and says who must share when they don’t', async () => {
    showAt('/hospital', { '/hospital': <IntakePage /> }, [findMock(SARA_NID, 'sara'), findMock(MAHMOUD_NID, 'mahmoud')]);
    search(SARA_NID);
    expect(await screen.findByRole('link', { name: 'Open record of Sara Ali' })).toHaveAttribute('href', `/hospital/patients/${SARA}`);
    expect(screen.queryByRole('region', { name: 'Register the patient' })).not.toBeInTheDocument();

    search(MAHMOUD_NID);
    expect(await screen.findByText('Registered, but not shared with Nile Valley General Hospital')).toBeInTheDocument();
    expect(screen.getByText(/Ask the patient to share their record with Nile Valley General Hospital/)).toBeInTheDocument();
    expect(screen.queryByRole('link', { name: /Open the record/ })).not.toBeInTheDocument();
  });
});

describe('StaffRecordPage', () => {
  const route = { '/hospital/patients/:patientId': <StaffRecordPage /> };

  it('shows what the hospital may see, with the desk’s actions and the open lab order', async () => {
    const { container } = showAt(`/hospital/patients/${SARA}`, route, [saraAccessMock(), saraRecordMock()]);
    expect(await screen.findByRole('heading', { name: 'Sara Ali' })).toBeInTheDocument();
    expect(screen.getByText(/^Ali Mahmoud \(Father\)/).textContent).toBe('Ali Mahmoud (Father)');
    for (const name of ['Record a visit', 'Upload a document', 'Edit details']) expect(screen.getByRole('button', { name })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Add lab results' })).toHaveAttribute('href', `/hospital/patients/${SARA}/results`);
    // Only the parts hospital staff can ever see.
    expect(screen.getAllByRole('tab').map((t) => t.textContent)).toEqual(['History', 'Visits', 'Lab results', 'Files']);
    // The history opens first: visits, lab orders and files only, never more than staff may see.
    expect(screen.getAllByRole('heading', { level: 4 }).map((h) => h.textContent)).toEqual(['Complete blood count and thyroid function ordered', 'Follow-up visit', 'Outpatient visit']);

    fireEvent.click(screen.getByRole('tab', { name: 'Lab results' }));
    expect(screen.getByRole('link', { name: 'Enter results: Complete blood count and thyroid function' })).toHaveAttribute('href', `/hospital/patients/${SARA}/results?order=lab-sara-cbc`);
    await noAxeViolations(container);
  });

  it('records a visit naming the attending doctor from this hospital', async () => {
    const { CreateEncounterMutation } = await import('../../record/documents');
    showAt(`/hospital/patients/${SARA}`, route, [
      saraAccessMock(),
      saraRecordMock(),
      nileDoctorsMock(),
      {
        request: {
          query: CreateEncounterMutation,
          variables: (v: Record<string, unknown>) => {
            const i = v.input as Record<string, unknown>;
            return i.patientId === SARA && i.doctorId === 'doctor-amal' && !('hospitalId' in i) && i.chiefComplaint === 'Follow-up after palpitations';
          },
        },
        result: { data: { createEncounter: { __typename: 'Encounter', id: 'enc-new' } } },
      },
    ]);
    fireEvent.click(await screen.findByRole('button', { name: 'Record a visit' }));
    const dialog = screen.getByRole('dialog', { name: 'Record a visit' });
    expect(within(dialog).queryByLabelText('Where')).not.toBeInTheDocument();
    expect(await within(dialog).findByRole('option', { name: 'Dr Amal Hassan (Internal Medicine)' })).toBeInTheDocument();
    fireEvent.change(within(dialog).getByLabelText(/^Attending doctor/), { target: { value: 'doctor-amal' } });
    fireEvent.change(within(dialog).getByLabelText(/^Reason for the visit/), { target: { value: 'Follow-up after palpitations' } });
    fireEvent.click(within(dialog).getByRole('button', { name: 'Record visit' }));
    expect(await screen.findByText('Visit recorded.')).toBeInTheDocument();
  });

  it('uploads a document after checking the file', async () => {
    const fetch = vi.spyOn(globalThis, 'fetch').mockResolvedValue(
      new Response(JSON.stringify({ id: 'file-new', originalName: 'referral.pdf', mimeType: 'application/pdf', sizeBytes: 18, category: 'documents', createdAt: new Date().toISOString(), downloadUrl: '/api/files/file-new' }), { status: 201 }),
    );
    showAt(`/hospital/patients/${SARA}`, route, [saraAccessMock(), saraRecordMock()]);
    fireEvent.click(await screen.findByRole('button', { name: 'Upload a document' }));
    const dialog = screen.getByRole('dialog', { name: 'Upload a document' });
    fireEvent.click(within(dialog).getByRole('button', { name: 'Upload' }));
    expect(within(dialog).getByText('Choose the file to upload.')).toBeInTheDocument();

    fireEvent.change(within(dialog).getByLabelText(/^File/), { target: { files: [new File(['x'], 'notes.docx', { type: 'application/msword' })] } });
    fireEvent.click(within(dialog).getByRole('button', { name: 'Upload' }));
    expect(within(dialog).getByText('Choose a PDF, PNG or JPEG file.')).toBeInTheDocument();
    expect(fetch).not.toHaveBeenCalled();

    fireEvent.change(within(dialog).getByLabelText(/^File/), { target: { files: [pdf('referral.pdf')] } });
    fireEvent.click(within(dialog).getByRole('button', { name: 'Upload' }));
    expect(await screen.findByText('referral.pdf was added to the documents.')).toBeInTheDocument();
    const [url, init] = fetch.mock.calls[0]!;
    expect(url).toBe(`/api/files?patientId=${SARA}&category=documents`);
    expect((init!.headers as Record<string, string>)['content-type']).toBe('application/pdf');
  });

  it('says so when the patient no longer shares their record with the hospital', async () => {
    const { accessMock } = await import('../../test/doctor');
    showAt(`/hospital/patients/${SARA}`, route, [accessMock(SARA, [])]);
    expect(await screen.findByText('You can’t see this record now')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Record a visit' })).not.toBeInTheDocument();
  });
});

describe('LabQueuePage', () => {
  it('lists tests waiting for results, oldest first, with a way in to each', async () => {
    const { container } = showAt('/hospital/lab', { '/hospital/lab': <LabQueuePage /> }, [labOrdersMock()]);
    const sara = await screen.findByRole('link', { name: 'Enter results: Complete blood count and thyroid function' });
    expect(sara).toHaveAttribute('href', `/hospital/patients/${SARA}/results?order=lab-sara-cbc`);
    expect(screen.getByText('Dr Nour Ibrahim')).toBeInTheDocument();
    expect(await screen.findByText(/Tests ordered at Nile Valley General Hospital/)).toBeInTheDocument();
    await noAxeViolations(container);
  });

  it('says when nothing is waiting', async () => {
    showAt('/hospital/lab', { '/hospital/lab': <LabQueuePage /> }, [emptyLabOrdersMock()]);
    expect(await screen.findByText('No tests are waiting for results.')).toBeInTheDocument();
  });
});

describe('LabResultsPage', () => {
  const route = { '/hospital/patients/:patientId/results': <LabResultsPage /> };

  it('checks each result, uploads the report and completes the order', async () => {
    const fetch = vi.spyOn(globalThis, 'fetch').mockResolvedValue(
      new Response(JSON.stringify({ id: 'file-lab', originalName: 'cbc.pdf', mimeType: 'application/pdf', sizeBytes: 18, category: 'labs', createdAt: new Date().toISOString(), downloadUrl: '/api/files/file-lab' }), { status: 201 }),
    );
    const { container } = showAt(
      `/hospital/patients/${SARA}/results?order=lab-sara-cbc`,
      route,
      [
        saraAccessMock(),
        saraRecordMock(),
        recordResultsMock(
          (i) =>
            i.labReportId === 'lab-sara-cbc' &&
            i.fileId === 'file-lab' &&
            i.summary === null &&
            JSON.stringify(i.results) ===
              JSON.stringify([
                { analyte: 'Haemoglobin', value: '12.9', unit: 'g/dL', referenceRange: '12.0-15.5', flag: 'normal' },
                { analyte: 'TSH', value: '2.1', unit: null, referenceRange: null, flag: null },
              ]),
        ),
      ],
      { from: 'lab' },
    );
    expect(await screen.findByText('Complete blood count and thyroid function, ordered ' + new Intl.DateTimeFormat('en', { dateStyle: 'medium' }).format(new Date()) + '.')).toBeInTheDocument();
    expect(screen.getByText('Sara will be told the results are ready.')).toBeInTheDocument();
    expect(screen.queryByLabelText('Test')).not.toBeInTheDocument(); // the order names the test

    // Nothing entered.
    fireEvent.click(screen.getByRole('button', { name: 'Save results' }));
    expect(await screen.findByText('Add at least one result, a summary or the report file.')).toBeInTheDocument();

    const row = (n: number) => within(screen.getByRole('group', { name: `Result ${n}` }));
    fireEvent.change(row(1).getByLabelText('Measured'), { target: { value: 'Haemoglobin' } });
    fireEvent.change(row(1).getByLabelText('Result'), { target: { value: '12.9' } });
    fireEvent.change(row(1).getByLabelText(/^Unit/), { target: { value: 'g/dL' } });
    fireEvent.change(row(1).getByLabelText(/^Normal range/), { target: { value: '12.0-15.5' } });
    fireEvent.change(row(1).getByLabelText(/^Flag/), { target: { value: 'normal' } });
    fireEvent.click(screen.getByRole('button', { name: 'Add another result' }));
    await waitFor(() => expect(row(2).getByLabelText('Measured')).toHaveFocus());
    fireEvent.change(row(2).getByLabelText('Measured'), { target: { value: 'TSH' } });
    fireEvent.click(screen.getByRole('button', { name: 'Save results' }));
    expect(row(2).getByText('Enter the result.')).toBeInTheDocument();
    expect(row(2).getByLabelText('Result')).toHaveFocus();
    expect(fetch).not.toHaveBeenCalled();
    await noAxeViolations(container);

    fireEvent.change(row(2).getByLabelText('Result'), { target: { value: '2.1' } });
    fireEvent.change(screen.getByLabelText(/^Report file/), { target: { files: [pdf('cbc.pdf')] } });
    fireEvent.click(screen.getByRole('button', { name: 'Save results' }));
    expect(await screen.findByText('Landed on /hospital/lab: Results saved: Complete blood count and thyroid function')).toBeInTheDocument();
    expect(fetch.mock.calls[0]![0]).toBe(`/api/files?patientId=${SARA}&category=labs`);
  });

  it('files a report that wasn’t ordered here, named by the lab', async () => {
    showAt(`/hospital/patients/${SARA}/results`, route, [
      saraAccessMock(),
      saraRecordMock(),
      recordResultsMock((i) => i.testName === 'Ferritin' && !('labReportId' in i) && i.summary === 'Low iron stores.' && Array.isArray(i.results) && i.results.length === 0 && i.fileId === null, 'Ferritin'),
    ]);
    expect(await screen.findByRole('heading', { name: 'Add a lab report' })).toBeInTheDocument();
    fireEvent.change(screen.getByLabelText(/^Summary/), { target: { value: 'Low iron stores.' } });
    fireEvent.click(screen.getByRole('button', { name: 'Save results' }));
    expect(screen.getByText('Enter the name of the test.')).toBeInTheDocument();
    expect(screen.getByLabelText(/^Test/)).toHaveFocus();
    fireEvent.change(screen.getByLabelText(/^Test/), { target: { value: 'Ferritin' } });
    fireEvent.click(screen.getByRole('button', { name: 'Save results' }));
    expect(await screen.findByText(`Landed on /hospital/patients/${SARA}: Results saved: Ferritin`)).toBeInTheDocument();
  });

  it('won’t take results for a test that already has them', async () => {
    const done = saraForStaff();
    done.labReports = done.labReports!.map((r) => ({ ...r, status: 'completed', resultedAt: new Date().toISOString() }));
    showAt(`/hospital/patients/${SARA}/results?order=lab-sara-cbc`, route, [saraAccessMock(), saraRecordMock(done)]);
    expect(await screen.findByText('Complete blood count and thyroid function isn’t waiting for results')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Save results' })).not.toBeInTheDocument();
  });
});

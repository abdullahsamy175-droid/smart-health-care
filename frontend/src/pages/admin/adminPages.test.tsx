import type { MockLink } from '@apollo/client/testing';
import { MockedProvider } from '@apollo/client/testing/react';
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import axe from 'axe-core';
import type { ReactNode } from 'react';
import { MemoryRouter, Route, Routes, useLocation } from 'react-router';
import { afterEach, describe, expect, it } from 'vitest';
import {
  AddDoctorToHospitalMutation,
  CreateDepartmentMutation,
  CreatePharmacyMutation,
  CreateStaffAccountMutation,
  ResendInvitationMutation,
  ReviewBreakGlassMutation,
  SetUserStatusMutation,
  VerifyAuditChainQuery,
} from '../../admin/documents';
import { startSession } from '../../auth/session';
import { createCache } from '../../lib/apollo';
import {
  accessesMock,
  auditMock,
  DELTA,
  facilitiesMock,
  failedSignIn,
  FATMA,
  hospitalCreated,
  HANY,
  KARIM,
  karimBreakGlass,
  karimRead,
  NILE,
  pendingReviewsMock,
  staffMock,
} from '../../test/admin';
import { authPayload, resetSession } from '../../test/auth';
import { AuditPage, summarizeDetails } from './AuditPage';
import { EmergencyReviewPage } from './EmergencyReviewPage';
import { FacilitiesPage } from './FacilitiesPage';
import { InviteStaffPage } from './InviteStaffPage';
import { StaffPage } from './StaffPage';
import i18n from '../../i18n';

function Landed() {
  const location = useLocation();
  return (
    <p>
      Landed on {location.pathname}
      {location.search}: {(location.state as { notice?: string } | null)?.notice}
    </p>
  );
}

function showAt(path: string, routes: Record<string, ReactNode>, mocks: MockLink.MockedResponse[]) {
  return render(
    <MockedProvider mocks={mocks} cache={createCache()}>
      <MemoryRouter initialEntries={[path]}>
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

const mutation = (query: MockLink.MockedResponse['request']['query'], variables: Record<string, unknown>, data: Record<string, unknown>): MockLink.MockedResponse => ({
  request: { query, variables },
  result: { data },
});

afterEach(resetSession);

describe('StaffPage', () => {
  const route = { '/admin': <StaffPage /> };

  it('lists staff with where they work and their status, and points to reviews waiting', async () => {
    const { container } = showAt('/admin', route, [staffMock(), pendingReviewsMock(1)]);
    const karim = (await screen.findByText('Dr Karim Fathy')).closest('tr')!;
    expect(within(karim).getByText('Nile Valley General Hospital')).toBeInTheDocument();
    expect(within(karim).getByText('Cardiology')).toBeInTheDocument();
    expect(within(karim).getByText('Active')).toBeInTheDocument();
    expect(within(screen.getByText('Dr Tarek Saleh').closest('tr')!).getByText('Private clinic only')).toBeInTheDocument();
    expect(within(screen.getByText('Omar Farouk').closest('tr')!).getByText('Lotus Pharmacy')).toBeInTheDocument();
    expect(within(screen.getByText('Dr Hany Samir').closest('tr')!).getByText('Invited')).toBeInTheDocument();
    expect(await screen.findByText('1 emergency access is waiting for review')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Review now' })).toHaveAttribute('href', '/admin/emergency');
    expect(screen.getByRole('link', { name: 'Invite staff' })).toHaveAttribute('href', '/admin/invite');
    await noAxeViolations(container);

    fireEvent.change(screen.getByLabelText('Status'), { target: { value: 'pending_verification' } });
    expect(screen.getAllByRole('row')).toHaveLength(2); // header and Dr Hany
    fireEvent.change(screen.getByLabelText('Status'), { target: { value: '' } });
    fireEvent.change(screen.getByLabelText('Search by name or email'), { target: { value: 'pharm' } });
    expect(screen.getByText('Omar Farouk')).toBeInTheDocument();
    expect(screen.queryByText('Dr Karim Fathy')).not.toBeInTheDocument();
  });

  it('suspends an account only after saying what it does', async () => {
    showAt('/admin', route, [
      staffMock(),
      pendingReviewsMock(0),
      mutation(SetUserStatusMutation, { userId: KARIM, status: 'suspended' }, { setUserStatus: { __typename: 'User', id: KARIM, status: 'suspended' } }),
      staffMock((list) => list.map((s) => (s.id === KARIM ? { ...s, status: 'suspended' } : s))),
    ]);
    fireEvent.click(await screen.findByRole('button', { name: 'Manage Dr Karim Fathy' }));
    const dialog = screen.getByRole('dialog', { name: 'Dr Karim Fathy' });
    expect(within(dialog).getByText('DOC-3002')).toBeInTheDocument();
    fireEvent.click(within(dialog).getByRole('button', { name: 'Suspend' }));
    const question = within(dialog).getByText(/Suspend Dr Karim Fathy\? They’ll be signed out everywhere/);
    expect(question.parentElement).toHaveFocus();
    fireEvent.click(within(dialog).getByRole('button', { name: 'Suspend account' }));
    expect(await within(dialog).findByText('Dr Karim Fathy’s account is suspended.')).toBeInTheDocument();
    expect(await within(dialog).findByRole('button', { name: 'Reactivate account' })).toBeInTheDocument();
    expect(within(dialog).getByRole('heading', { name: 'Account status' })).toHaveFocus();
  });

  it('sends an invited person a new code, and says when they must wait', async () => {
    showAt('/admin', route, [
      staffMock(),
      pendingReviewsMock(0),
      { request: { query: ResendInvitationMutation, variables: { userId: HANY } }, result: { errors: [{ message: 'Please wait 39 seconds before sending another code.', extensions: { code: 'RATE_LIMITED' } }] } as never },
      mutation(ResendInvitationMutation, { userId: HANY }, { resendStaffInvitation: true }),
    ]);
    fireEvent.click(await screen.findByRole('button', { name: 'Manage Dr Hany Samir' }));
    const dialog = screen.getByRole('dialog', { name: 'Dr Hany Samir' });
    expect(within(dialog).getByText(/haven’t activated their account yet/)).toBeInTheDocument();
    fireEvent.click(within(dialog).getByRole('button', { name: 'Send a new code' }));
    expect(await within(dialog).findByText('Please wait 39 seconds before sending another code.')).toBeInTheDocument();
    fireEvent.click(within(dialog).getByRole('button', { name: 'Send a new code' }));
    expect(await within(dialog).findByText('A new code was emailed to dr.hany@demo.test.')).toBeInTheDocument();
  });

  it('adds a doctor to another hospital', async () => {
    showAt('/admin', route, [
      staffMock(),
      pendingReviewsMock(0),
      facilitiesMock(),
      mutation(AddDoctorToHospitalMutation, { doctorId: 'doctor-karim', hospitalId: DELTA.id }, { addDoctorToHospital: true }),
      staffMock((list) => list.map((s) => (s.id === KARIM ? { ...s, hospitals: [DELTA, NILE] } : s))),
    ]);
    fireEvent.click(await screen.findByRole('button', { name: 'Manage Dr Karim Fathy' }));
    const dialog = screen.getByRole('dialog', { name: 'Dr Karim Fathy' });
    expect(within(dialog).getByRole('button', { name: 'Remove from Nile Valley General Hospital' })).toBeInTheDocument();
    // Hospitals he already works at aren't offered again.
    expect(await within(dialog).findByRole('option', { name: 'Delta University Hospital' })).toBeInTheDocument();
    expect(within(dialog).queryByRole('option', { name: 'Nile Valley General Hospital' })).not.toBeInTheDocument();
    fireEvent.change(within(dialog).getByLabelText('Add a hospital'), { target: { value: DELTA.id } });
    fireEvent.click(within(dialog).getByRole('button', { name: 'Add' }));
    expect(await within(dialog).findByText('Added to Delta University Hospital.')).toBeInTheDocument();
    expect(await within(dialog).findByRole('button', { name: 'Remove from Delta University Hospital' })).toBeInTheDocument();
  });

  it('won’t let an administrator lock themselves out', async () => {
    startSession(authPayload('admin'));
    showAt('/admin', route, [staffMock(), pendingReviewsMock(0)]);
    fireEvent.click(await screen.findByRole('button', { name: 'Manage Hana Mostafa' }));
    const dialog = screen.getByRole('dialog', { name: 'Hana Mostafa' });
    expect(within(dialog).getByText('This is your own account. Another administrator must change its status.')).toBeInTheDocument();
    expect(within(dialog).queryByRole('button', { name: 'Suspend' })).not.toBeInTheDocument();
  });
});

describe('InviteStaffPage', () => {
  const route = { '/admin/invite': <InviteStaffPage /> };

  it('asks for what each role needs, then sends the invitation', async () => {
    const { container } = showAt('/admin/invite', route, [
      facilitiesMock(),
      mutation(
        CreateStaffAccountMutation,
        { input: { role: 'hospital_staff', email: 'nadia.lab@demo.test', fullName: 'Nadia Lab', phone: '01000000951', hospitalId: NILE.id, jobTitle: null } },
        { createStaffAccount: { __typename: 'User', id: 'user-nadia', email: 'nadia.lab@demo.test' } },
      ),
    ]);
    expect(await screen.findByRole('checkbox', { name: 'Delta University Hospital' })).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Send invitation' }));
    expect(screen.getByText('Enter their full name.')).toBeInTheDocument();
    expect(screen.getByText('Enter their work email.')).toBeInTheDocument();
    expect(screen.getByText('Enter the doctor’s specialty.')).toBeInTheDocument();
    expect(screen.getByText('Enter the medical license number.')).toBeInTheDocument();
    expect(screen.getByLabelText(/^Full name/)).toHaveFocus();
    await noAxeViolations(container);

    fireEvent.click(screen.getByRole('radio', { name: /^Hospital staff/ }));
    expect(screen.queryByLabelText('Specialty')).not.toBeInTheDocument();
    fireEvent.change(screen.getByLabelText(/^Full name/), { target: { value: 'Nadia Lab' } });
    fireEvent.change(screen.getByLabelText('Work email'), { target: { value: ' Nadia.Lab@demo.test ' } });
    fireEvent.change(screen.getByLabelText(/^Mobile phone/), { target: { value: '010 0000 0951' } });
    fireEvent.click(screen.getByRole('button', { name: 'Send invitation' }));
    expect(screen.getByText('Choose the hospital they work at.')).toBeInTheDocument();
    expect(screen.getByLabelText('Hospital')).toHaveFocus();
    fireEvent.change(screen.getByLabelText('Hospital'), { target: { value: NILE.id } });
    fireEvent.click(screen.getByRole('button', { name: 'Send invitation' }));
    expect(await screen.findByText('Landed on /admin: Invitation sent to nadia.lab@demo.test. The account shows as Invited until they set their password.')).toBeInTheDocument();
  });

  it('shows the server’s reason when the account already exists', async () => {
    showAt('/admin/invite', route, [
      facilitiesMock(),
      {
        request: { query: CreateStaffAccountMutation, variables: () => true },
        result: { errors: [{ message: 'An account with this email, phone or license number already exists.', extensions: { code: 'CONFLICT' } }] },
      } as never,
    ]);
    fireEvent.click(await screen.findByRole('radio', { name: /^Administrator/ }));
    expect(screen.getByText(/Invite only people who need that/)).toBeInTheDocument();
    fireEvent.change(screen.getByLabelText(/^Full name/), { target: { value: 'Hana Mostafa' } });
    fireEvent.change(screen.getByLabelText('Work email'), { target: { value: 'admin@demo.test' } });
    fireEvent.click(screen.getByRole('button', { name: 'Send invitation' }));
    expect(await screen.findByText('An account with this email, phone or license number already exists.')).toBeInTheDocument();
  });
});

describe('FacilitiesPage', () => {
  const route = { '/admin/facilities': <FacilitiesPage /> };

  it('lists hospitals with their departments, and pharmacies', async () => {
    const { container } = showAt('/admin/facilities', route, [facilitiesMock()]);
    const nile = (await screen.findByText('Nile Valley General Hospital')).closest('tr')!;
    expect(within(nile).getByText('License HOS-1001')).toBeInTheDocument();
    expect(within(nile).getByText('12 Corniche St, Garden City')).toBeInTheDocument();
    expect(within(nile).getByText('Cardiology, Emergency, Internal Medicine, Laboratory')).toBeInTheDocument();
    expect(within(screen.getByText('Delta University Hospital').closest('tr')!).getByText('Mansoura, Dakahlia')).toBeInTheDocument();
    await noAxeViolations(container);
    fireEvent.click(screen.getByRole('tab', { name: 'Pharmacies (2)' }));
    expect(screen.getByText('Sea Breeze Pharmacy')).toBeInTheDocument();
    expect(screen.getByText('Nasr City, Cairo')).toBeInTheDocument();
  });

  it('adds a pharmacy after checking the form', async () => {
    showAt('/admin/facilities', route, [
      facilitiesMock(),
      mutation(
        CreatePharmacyMutation,
        { input: { name: 'Nile Corner Pharmacy', licenseNumber: 'PH-2003', governorate: 'Giza', city: 'Dokki', address: null, phone: null } },
        { createPharmacy: { __typename: 'Pharmacy', id: 'pharmacy-new', name: 'Nile Corner Pharmacy' } },
      ),
      facilitiesMock(),
    ]);
    fireEvent.click(await screen.findByRole('button', { name: 'Add pharmacy' }));
    const dialog = screen.getByRole('dialog', { name: 'Add a pharmacy' });
    expect(within(dialog).queryByLabelText(/^Email/)).not.toBeInTheDocument();
    fireEvent.click(within(dialog).getByRole('button', { name: 'Add' }));
    expect(within(dialog).getByText('Enter the name.')).toBeInTheDocument();
    expect(within(dialog).getByText('Choose the governorate.')).toBeInTheDocument();
    expect(within(dialog).getByLabelText('Name')).toHaveFocus();
    fireEvent.change(within(dialog).getByLabelText('Name'), { target: { value: 'Nile Corner Pharmacy' } });
    fireEvent.change(within(dialog).getByLabelText('License number'), { target: { value: 'PH-2003' } });
    fireEvent.change(within(dialog).getByLabelText('Governorate'), { target: { value: 'Giza' } });
    fireEvent.change(within(dialog).getByLabelText('City or district'), { target: { value: 'Dokki' } });
    fireEvent.click(within(dialog).getByRole('button', { name: 'Add' }));
    expect(await screen.findByText('Nile Corner Pharmacy was added.')).toBeInTheDocument();
    expect(screen.getByRole('tab', { name: 'Pharmacies (2)' })).toHaveAttribute('aria-selected', 'true');
  });

  it('adds a department to a hospital', async () => {
    showAt('/admin/facilities', route, [
      facilitiesMock(undefined, 1),
      mutation(CreateDepartmentMutation, { hospitalId: DELTA.id, name: 'Radiology' }, { createDepartment: { __typename: 'Department', id: 'dept-new', name: 'Radiology' } }),
      facilitiesMock('Radiology'),
    ]);
    fireEvent.click(await screen.findByRole('button', { name: 'Add department to Delta University Hospital' }));
    const dialog = screen.getByRole('dialog', { name: 'Add a department' });
    fireEvent.click(within(dialog).getByRole('button', { name: 'Add department' }));
    expect(within(dialog).getByText('Enter the department’s name.')).toBeInTheDocument();
    fireEvent.change(within(dialog).getByLabelText('Department name'), { target: { value: ' Radiology ' } });
    fireEvent.click(within(dialog).getByRole('button', { name: 'Add department' }));
    expect(await screen.findByText('Radiology was added to Delta University Hospital.')).toBeInTheDocument();
    expect(await screen.findByText('Internal Medicine, Paediatrics, Pulmonology, Radiology')).toBeInTheDocument();
  });
});

describe('AuditPage', () => {
  const route = { '/admin/audit': <AuditPage /> };

  it('reads each event in words, and narrows to one person', async () => {
    const { container } = showAt('/admin/audit', route, [
      auditMock({}, [karimRead, karimBreakGlass, failedSignIn, hospitalCreated]),
      auditMock({ actorUserId: KARIM }, [karimRead, karimBreakGlass]),
    ]);
    // The action names are also options in the filter, so wait for the rows themselves.
    expect(await screen.findByText('Prescriptions · Emergency access')).toBeInTheDocument();
    expect(screen.getByRole('cell', { name: /^Viewed under emergency access/ })).toBeInTheDocument();
    expect(screen.getByText('duration minutes: 30')).toBeInTheDocument();
    expect(screen.getByText('Not signed in')).toBeInTheDocument();
    expect(screen.getByRole('cell', { name: /^Added hospital/ })).toHaveTextContent('name: Nile Valley General Hospital');
    expect(screen.getAllByRole('link', { name: /show only events about this record$/ })[0]).toHaveTextContent('Record …-fatma');
    await noAxeViolations(container);

    fireEvent.click(screen.getAllByRole('link', { name: 'Show only events by Dr Karim Fathy' })[0]!);
    expect(await screen.findByText('Only events by Dr Karim Fathy')).toBeInTheDocument();
    await waitFor(() => expect(screen.queryByText('Not signed in')).not.toBeInTheDocument());
  });

  it('opens with the filters an emergency review links to, and removes one', async () => {
    showAt(`/admin/audit?actor=${KARIM}&patient=${FATMA}&from=2026-12-20`, route, [
      auditMock({ actorUserId: KARIM, patientId: FATMA, from: new Date('2026-12-20T00:00:00').toISOString() }, [karimBreakGlass]),
      auditMock({ actorUserId: KARIM, from: new Date('2026-12-20T00:00:00').toISOString() }, [karimBreakGlass]),
    ]);
    expect(await screen.findByText('duration minutes: 30')).toBeInTheDocument();
    expect(screen.getByLabelText('From')).toHaveValue('2026-12-20');
    fireEvent.click(screen.getByRole('button', { name: 'Remove this filter: Only events about one patient’s record' }));
    await waitFor(() => expect(screen.queryByText('Only events about one patient’s record')).not.toBeInTheDocument());
    expect(screen.getByText('Only events by Dr Karim Fathy')).toBeInTheDocument();
  });

  it('checks that the log is intact', async () => {
    showAt('/admin/audit', route, [
      auditMock({}, [hospitalCreated]),
      {
        request: { query: VerifyAuditChainQuery },
        result: { data: { verifyAuditChain: { __typename: 'AuditChainReport', valid: false, checkedRows: 370, verifiedAt: new Date().toISOString(), problem: { __typename: 'AuditChainProblem', kind: 'HASH_MISMATCH', detail: 'Row 12 hash differs' } } } },
      },
    ]);
    fireEvent.click(await screen.findByRole('button', { name: 'Check the log is intact' }));
    expect(await screen.findByText('The log has been tampered with')).toBeInTheDocument();
    expect(screen.getByText('An entry was edited after it was written.')).toBeInTheDocument();
  });

  it('summarizes details without dumping them', () => {
    const t = i18n.t.bind(i18n);
    expect(summarizeDetails({ section: 'labs', basis: 'consent', view: 'lab_queue' }, t)).toBe('Lab results · Your sharing · view: lab queue');
    expect(summarizeDetails({ items: [1, 2], nested: { a: 1 } }, t)).toBe('');
    expect(summarizeDetails(null, t)).toBe('');
  });
});

describe('EmergencyReviewPage', () => {
  it('shows what waits for review, and needs a reason to mark one not justified', async () => {
    const notes = 'She was awake and could have been asked; consent had just been revoked.';
    const { container } = render(
      <MockedProvider
        cache={createCache()}
        mocks={[
          accessesMock(),
          mutation(
            ReviewBreakGlassMutation,
            { id: 'bg-karim', outcome: 'not_justified', notes },
            { reviewBreakGlass: { __typename: 'BreakGlassAccess', id: 'bg-karim', reviewedAt: new Date().toISOString(), outcome: 'not_justified', reviewNotes: notes, reviewedByName: 'Hana Mostafa' } },
          ),
          accessesMock({ outcome: 'not_justified', notes }),
          pendingReviewsMock(0),
        ]}
      >
        <MemoryRouter>
          <main>
            <EmergencyReviewPage />
          </main>
        </MemoryRouter>
      </MockedProvider>,
    );
    const card = (await screen.findByRole('article', { name: 'Dr Karim Fathy' })) as HTMLElement;
    expect(within(card).getByText('Still open')).toBeInTheDocument();
    expect(within(card).getByText(/, for 30 minutes$/)).toBeInTheDocument();
    expect(within(card).getByRole('link', { name: 'What they opened during Dr Karim Fathy’s emergency access' }).getAttribute('href')).toMatch(
      new RegExp(`^/admin/audit\\?actor=${KARIM}&patient=${FATMA}&from=\\d{4}-\\d{2}-\\d{2}$`),
    );
    const nour = screen.getByText('Dr Nour Ibrahim').closest('tr')!;
    expect(within(nour).getByText('Justified')).toBeInTheDocument();
    expect(within(nour).getByText('by Hana Mostafa')).toBeInTheDocument();
    await noAxeViolations(container);

    fireEvent.click(within(card).getByRole('button', { name: 'Not justified' }));
    const dialog = screen.getByRole('dialog', { name: 'Mark as not justified' });
    fireEvent.click(within(dialog).getByRole('button', { name: 'Save review' }));
    expect(within(dialog).getByText('Say why it wasn’t justified, for the record.')).toBeInTheDocument();
    fireEvent.change(within(dialog).getByLabelText(/^Notes/), { target: { value: notes } });
    fireEvent.click(within(dialog).getByRole('button', { name: 'Save review' }));
    expect(await screen.findByText('Review saved: Dr Karim Fathy, not justified.')).toBeInTheDocument();
    expect(screen.getByText('Nothing is waiting for review.')).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: /Waiting for review/ })).toHaveFocus();
  });
});

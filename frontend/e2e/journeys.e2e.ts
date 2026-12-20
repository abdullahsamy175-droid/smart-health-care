import { expect, test, type Page } from '@playwright/test';
import { codeSentTo, prescriptionCode } from './support/state';
import { DEMO_PASSWORD, PEOPLE, signIn, signOut } from './support/session';

/*
 * Whole journeys through the real app and API, across roles, on the seeded data
 * (docs/SEED.md). Each one changes the database, so they run in this order on a fresh seed.
 */

const NID = { omarSherif: '30109172190617', mahmoud: '25801091290417' };

async function findPatient(page: Page, nationalId: string) {
  await page.getByLabel(/^National ID/).first().fill(nationalId);
  await page.getByRole('button', { name: 'Find', exact: true }).click();
}

test('a patient shares with a doctor, who prescribes; the pharmacy dispenses and the patient sees it', async ({ page }) => {
  // Omar Sherif's record is empty and shared with nobody.
  await signIn(page, PEOPLE.omarSherif);
  await page.getByRole('link', { name: 'Sharing' }).first().click();
  await page.getByRole('button', { name: 'Share my record' }).click();
  const share = page.getByRole('dialog', { name: 'Share my record' });
  await share.getByRole('radio', { name: 'Doctor' }).check();
  await share.getByRole('searchbox').fill('Tarek');
  await share.getByRole('button', { name: /Dr Tarek Saleh/ }).click();
  for (const box of await share.getByRole('checkbox').all()) await box.check();
  await share.getByRole('button', { name: 'Share', exact: true }).click();
  await expect(page.getByText('Your record is now shared with Dr Tarek Saleh.')).toBeVisible();
  await signOut(page, PEOPLE.omarSherif.name);

  // Dr Tarek finds him and prescribes.
  await signIn(page, PEOPLE.tarek);
  await findPatient(page, NID.omarSherif);
  await page.getByRole('link', { name: 'Open record of Omar Sherif' }).first().click();
  await expect(page.getByRole('heading', { name: 'Omar Sherif', level: 1 })).toBeVisible();
  await page.getByRole('link', { name: 'Write a prescription' }).click();
  await page.getByLabel(/^Find a medicine/).fill('parac');
  await page.getByRole('button', { name: 'Paracetamol 500 mg · tablet' }).click();
  await page.getByLabel(/^Dose/).fill('1 tablet');
  await page.getByLabel(/^How often/).fill('every 8 hours when needed');
  await page.getByLabel(/^Quantity to dispense/).fill('20');
  await page.getByRole('button', { name: 'Issue prescription' }).click();
  const issued = page.getByText(/Prescription issued: RX-/);
  await expect(issued).toBeVisible();
  const code = (await issued.textContent())!.match(/RX-[A-Z0-9-]+/)![0];
  await signOut(page, PEOPLE.tarek.name);

  // The pharmacist dispenses it from the code the patient shows.
  await signIn(page, PEOPLE.omar);
  await page.getByLabel(/^Prescription code/).fill(code.toLowerCase().replaceAll('-', ' '));
  await page.getByRole('button', { name: 'Find', exact: true }).click();
  await expect(page.getByText('Omar Sherif', { exact: true })).toBeVisible();
  await page.getByLabel('I’ve checked the patient’s name and age').check();
  await page.getByRole('button', { name: 'Dispense all' }).click();
  await expect(page.getByText('Fully dispensed. The patient has been told.')).toBeVisible();
  await signOut(page, PEOPLE.omar.name);

  // The patient is told, and the prescription shows as collected.
  await signIn(page, PEOPLE.omarSherif);
  await page.goto('/notifications');
  await expect(page.getByRole('link', { name: 'Prescription dispensed' })).toBeVisible();
  await expect(page.getByText('Your prescription was fully dispensed.')).toBeVisible();
  await page.goto('/patient/prescriptions');
  const past = page.getByRole('region', { name: 'Past prescriptions' }).getByRole('article', { name: 'Paracetamol' });
  await expect(past).toContainText('Prescribed by Dr Tarek Saleh');
  await expect(past).toContainText('20 of 20 collected');
});

test('a doctor opens a record in an emergency; the patient sees it and an admin reviews it', async ({ page }) => {
  await signIn(page, PEOPLE.karim);
  await findPatient(page, NID.mahmoud);
  await expect(page.getByText('You don’t have access to this patient’s record')).toBeVisible();
  await page.getByRole('button', { name: 'Emergency access' }).click();
  const dialog = page.getByRole('dialog', { name: 'Open this record in an emergency?' });
  await dialog.getByLabel(/What is the emergency/).fill('Collapsed in the clinic corridor; need his anticoagulant and allergy history now.');
  await dialog.getByLabel('For how long').selectOption('30');
  await dialog.getByRole('button', { name: 'Open record' }).click();
  await expect(page.getByText(/Emergency access until/)).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Mahmoud Ibrahim', level: 1 })).toBeVisible();
  await signOut(page, PEOPLE.karim.name);

  await signIn(page, PEOPLE.mahmoud);
  await page.goto('/patient/access-log');
  await expect(page.getByRole('main').getByText('Dr Karim Fathy').first()).toBeVisible();
  await signOut(page, PEOPLE.mahmoud.name);

  await signIn(page, PEOPLE.admin);
  await expect(page.getByText(/emergency accesses? (is|are) waiting for review/)).toBeVisible();
  await page.getByRole('link', { name: 'Review now' }).click();
  const card = page.getByRole('article').filter({ hasText: 'Collapsed in the clinic corridor' });
  await card.getByRole('button', { name: 'Justified', exact: true }).click();
  await page.getByRole('dialog').getByRole('button', { name: 'Save review' }).click();
  await expect(page.getByText('Review saved: Dr Karim Fathy, justified.')).toBeVisible();
  await expect(page.getByRole('row').filter({ hasText: 'Collapsed in the clinic corridor' })).toContainText('Justified');
});

test('the hospital registers a new patient, who then signs up and finds their visit', async ({ page }) => {
  // Generated National ID (not real): born 12 June 1995 in Cairo, male, 9xx serial.
  const nationalId = '29506120190937';
  await signIn(page, PEOPLE.mona);
  await findPatient(page, nationalId);
  await expect(page.getByText('Not registered yet')).toBeVisible();
  const form = page.getByRole('region', { name: 'Register the patient' });
  await expect(form.getByText('Male')).toBeVisible();
  await page.getByLabel('First name').fill('Tamer');
  await page.getByLabel('Last name').fill('Nabil');
  await page.getByLabel(/^Governorate/).fill('Cairo');
  await page.getByLabel(/The patient agreed in person/).check();
  await page.getByRole('button', { name: 'Register patient' }).click();
  await expect(page.getByText('Tamer Nabil is registered.')).toBeVisible();

  await page.getByRole('button', { name: 'Record a visit' }).click();
  const visit = page.getByRole('dialog', { name: 'Record a visit' });
  await visit.getByLabel(/^Attending doctor/).selectOption({ label: 'Dr Amal Hassan (Internal Medicine)' });
  await visit.getByLabel(/^Reason for the visit/).fill('Sprained ankle at football');
  await visit.getByRole('button', { name: 'Record visit' }).click();
  await expect(page.getByText('Sprained ankle at football').first()).toBeVisible();
  await signOut(page, PEOPLE.mona.name);

  // He signs up with the same National ID and confirms his email with the code.
  const email = 'tamer.nabil@demo.test';
  const before = Date.now();
  await page.getByRole('link', { name: 'Create your account' }).click();
  await page.getByLabel(/^National ID number/).fill(nationalId);
  await page.getByLabel('First name').fill('Tamer');
  await page.getByLabel('Last name').fill('Nabil');
  await page.getByLabel('Email address').fill(email);
  await page.getByLabel('Choose a password').fill(DEMO_PASSWORD);
  await page.getByLabel(/I agree that my medical records/).check();
  await page.getByRole('button', { name: 'Create account' }).click();
  await expect(page).toHaveURL(/\/verify-email/);
  await page.getByLabel('6-digit code').fill(await codeSentTo(email, before));
  await page.getByRole('button', { name: 'Confirm and sign in' }).click();
  await expect(page).toHaveURL(/\/patient$/);
  await expect(page.getByText('Sprained ankle at football').first()).toBeVisible();
});

test('an admin invites a pharmacist, who activates the account and dispenses', async ({ page }) => {
  const email = 'heba.pharm@demo.test';
  await signIn(page, PEOPLE.admin);
  await page.getByRole('link', { name: 'Invite staff' }).click();
  await page.getByRole('radio', { name: /^Pharmacist/ }).check();
  await page.getByLabel(/^Full name/).fill('Heba Youssef');
  await page.getByLabel('Work email').fill(email);
  await page.getByLabel(/^Pharmacy/).selectOption({ label: 'Lotus Pharmacy' });
  await page.getByLabel(/^Pharmacist license number/).fill('PHA-4009');
  const before = Date.now();
  await page.getByRole('button', { name: 'Send invitation' }).click();
  await expect(page.getByText(`Invitation sent to ${email}.`, { exact: false })).toBeVisible();
  await expect(page.getByRole('row').filter({ hasText: 'Heba Youssef' })).toContainText('Invited');
  await signOut(page, PEOPLE.admin.name);

  await page.getByRole('link', { name: 'Activate your account' }).click();
  await page.getByLabel(/^Work email address|^Email address/).fill(email);
  await page.getByLabel('6-digit code').fill(await codeSentTo(email, before));
  await page.getByLabel('Choose a password').fill('Pharmacy-Shift-42');
  await page.getByRole('button', { name: 'Activate and sign in' }).click();
  await expect(page).toHaveURL(/\/pharmacy$/);

  await page.getByLabel(/^Prescription code/).fill(prescriptionCode('Mariam Khaled'));
  await page.getByRole('button', { name: 'Find', exact: true }).click();
  await expect(page.getByText('Mariam Khaled', { exact: true })).toBeVisible();
  await page.getByLabel('I’ve checked the patient’s name and age').check();
  await page.getByRole('button', { name: 'Dispense all' }).click();
  await expect(page.getByText('Fully dispensed. The patient has been told.')).toBeVisible();
});

test('people only reach their own role’s pages, and return where they were after signing in', async ({ page }) => {
  await page.goto('/doctor/prescriptions');
  await expect(page).toHaveURL(/\/sign-in/);
  await page.getByLabel('Email address').fill(PEOPLE.karim.email);
  await page.getByLabel('Password', { exact: true }).fill(DEMO_PASSWORD);
  await page.getByRole('button', { name: 'Sign in', exact: true }).click();
  await expect(page).toHaveURL(/\/doctor\/prescriptions$/);
  await page.goto('/admin/audit');
  await expect(page).toHaveURL(/\/doctor$/);
  await signOut(page, PEOPLE.karim.name);

  await page.goto('/sign-in');
  await page.getByLabel('Email address').fill(PEOPLE.sara.email);
  await page.getByLabel('Password', { exact: true }).fill('Not-the-password-1');
  await page.getByRole('button', { name: 'Sign in', exact: true }).click();
  await expect(page.getByRole('alert')).toBeVisible();
  await expect(page).toHaveURL(/\/sign-in/);
});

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

/** A date some days from today, as a date input takes it (the browser runs in Cairo time). */
function dayAhead(days: number) {
  const d = new Date(Date.now() + days * 86_400_000);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

test('anyone with a patient’s emergency QR code can open it without signing in; the patient sees it and can turn it off', async ({ page, browser }) => {
  await signIn(page, PEOPLE.sara);
  await page.getByRole('link', { name: 'Sharing' }).first().click();
  const loaded = page.waitForResponse((r) => r.request().postDataJSON()?.operationName === 'MyEmergencyCard');
  await page.getByRole('link', { name: 'Emergency card' }).click();
  await expect(page.getByRole('img', { name: 'QR code for your emergency card' })).toBeVisible();
  const token = ((await (await loaded).json()) as { data: { myEmergencyCard: { token: string } } }).data.myEmergencyCard.token;
  const cardUrl = `${new URL(page.url()).origin}/emergency#${token}`;

  // A paramedic scans it on their own phone: no account, no sign-in.
  const stranger = await browser.newContext({ timezoneId: 'Africa/Cairo', locale: 'en-GB' });
  const phone = await stranger.newPage();
  await phone.goto(cardUrl);
  await expect(phone.getByRole('heading', { name: 'Emergency medical information' })).toBeVisible();
  await expect(phone.getByRole('heading', { name: 'Sara Ali', level: 2 })).toBeVisible();
  await expect(phone.getByText('Amoxicillin')).toBeVisible();
  await expect(phone.getByText('Ali Mahmoud · Father')).toBeVisible();

  // Sara sees that it was opened, and by whom (someone not signed in).
  await page.goto('/patient/access-log');
  await expect(page.getByText('Someone who scanned your card').first()).toBeVisible();
  await expect(page.getByText('Opened your emergency card').first()).toBeVisible();
  await page.goto('/notifications');
  await expect(page.getByText('Your emergency card was opened').first()).toBeVisible();

  // She turns it off; the same code no longer opens anything.
  await page.goto('/patient/emergency-card');
  await page.getByRole('button', { name: 'Turn off' }).click();
  await page.getByRole('dialog', { name: 'Turn off your emergency card?' }).getByRole('button', { name: 'Turn off' }).click();
  await expect(page.getByText('Your emergency card is off. The QR code no longer works.')).toBeVisible();
  await phone.reload();
  await expect(phone.getByRole('heading', { name: 'This card isn’t valid' })).toBeVisible();
  await stranger.close();
});

test('a patient asks for an appointment; the doctor suggests another time; the hospital desk confirms another request', async ({ page }) => {
  await signIn(page, PEOPLE.sara);
  await page.getByRole('link', { name: 'Appointments' }).first().click();
  await page.getByRole('button', { name: 'Ask for an appointment' }).click();
  const ask = page.getByRole('dialog', { name: 'Ask for an appointment' });
  await ask.getByRole('searchbox').fill('Tarek');
  await ask.getByRole('button', { name: /Dr Tarek Saleh/ }).click();
  await ask.getByLabel(/^Date/).fill(dayAhead(4));
  await ask.getByLabel(/^Time/).fill('09:00');
  await ask.getByLabel(/^Reason for the visit/).fill('Thyroid blood test results');
  await ask.getByRole('button', { name: 'Send request' }).click();
  await expect(page.getByText('Your request was sent to Dr Tarek Saleh. You’ll get a notification when they reply.')).toBeVisible();
  await expect(page.getByRole('region', { name: 'Upcoming' }).getByRole('article').filter({ hasText: 'Dr Tarek Saleh' })).toContainText('Waiting for a reply');
  await signOut(page, PEOPLE.sara.name);

  // Dr Tarek can't see her at 9; he offers 11:30 the same day, with a note.
  await signIn(page, PEOPLE.tarek);
  await page.getByRole('link', { name: 'Appointments' }).first().click();
  const request = page.getByRole('region', { name: /^Waiting for a reply/ }).getByRole('article').filter({ hasText: 'Sara Ali' });
  await expect(request).toContainText('Reason: Thyroid blood test results');
  await request.getByRole('button', { name: 'Suggest another time' }).click();
  const move = page.getByRole('dialog', { name: 'Another time for Sara Ali' });
  await move.getByLabel(/^Time/).fill('11:30');
  await move.getByLabel(/^Note for the patient/).fill('Mornings are full that day; 11:30 is free.');
  await move.getByRole('button', { name: 'Confirm' }).click();
  await expect(page.getByText(/Moved to .+11:30.*\. Sara Ali is told\./)).toBeVisible();
  await signOut(page, PEOPLE.tarek.name);

  // The Nile Valley desk confirms Sara's earlier request to Dr Karim (from the seed).
  await signIn(page, PEOPLE.mona);
  await page.getByRole('link', { name: 'Appointments' }).first().click();
  const karim = page.getByRole('region', { name: /^Waiting for a reply/ }).getByRole('article').filter({ hasText: 'Sara Ali' });
  await expect(karim).toContainText('With Dr Karim Fathy');
  await karim.getByRole('button', { name: 'Confirm' }).click();
  await expect(page.getByText(/Confirmed for .+\. Sara Ali is told\./)).toBeVisible();
  await signOut(page, PEOPLE.mona.name);

  // Sara sees both confirmed, with Dr Tarek's note.
  await signIn(page, PEOPLE.sara);
  await page.goto('/patient/appointments');
  const upcoming = page.getByRole('region', { name: 'Upcoming' });
  const tarek = upcoming.getByRole('article').filter({ hasText: 'Dr Tarek Saleh' });
  await expect(tarek).toContainText('Confirmed');
  await expect(tarek).toContainText('From the clinic: Mornings are full that day; 11:30 is free.');
  await expect(tarek).toContainText(/You asked for .+9:00/);
  await expect(upcoming.getByRole('article').filter({ hasText: 'Dr Karim Fathy' })).toContainText('Confirmed');
  await page.goto('/notifications');
  await expect(page.getByText('Appointment confirmed').first()).toBeVisible();
  await expect(page.getByText(/Mornings are full that day/).first()).toBeVisible();
});

test('a patient sets medicine reminders and stops them', async ({ page }) => {
  await signIn(page, PEOPLE.sara);
  await page.getByRole('link', { name: 'Prescriptions' }).first().click();
  // The seed set reminders for her paracetamol course.
  await expect(page.getByText('Reminders at 06:00, 14:00, 22:00')).toBeVisible();
  await page.getByRole('button', { name: 'Stop reminders for Paracetamol' }).click();
  await expect(page.getByText('Reminders for Paracetamol stopped.')).toBeVisible();

  await page.getByRole('button', { name: 'Remind me to take Paracetamol' }).click();
  const dialog = page.getByRole('dialog', { name: 'Reminders for Paracetamol' });
  await expect(dialog.getByLabel('Time 1', { exact: true })).toHaveValue('06:00'); // from "every 8 hours"
  await dialog.getByRole('button', { name: 'Remove time 1' }).click();
  await dialog.getByLabel('Time 2', { exact: true }).fill('21:00');
  await dialog.getByRole('button', { name: 'Save reminders' }).click();
  await expect(page.getByText('Reminders at 14:00, 21:00')).toBeVisible();
});

import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Page } from '@playwright/test';
import { prescriptionCode } from './support/state';
import { PEOPLE, signIn, type Person } from './support/session';

/*
 * Accessibility check of every page, signed in as each role, against the real backend and the
 * seeded data: axe-core with the WCAG 2.0 and 2.1 A and AA rules, colour contrast included (the
 * component tests can't check contrast without real styles). Each page is checked at desktop width,
 * at 390 px (the patient's phone) and at 320 px, where WCAG 1.4.10 (reflow) requires that the page
 * never scrolls sideways (a table may scroll inside its own frame). Some dialogs are checked open.
 *
 * A11Y_BEST_PRACTICE=1 adds axe's best-practice rules (landmarks, heading order…) for an audit run.
 */

const WIDTHS = [
  { name: 'desktop', width: 1280, height: 800 },
  { name: 'phone', width: 390, height: 844 },
  { name: '320px', width: 320, height: 640 },
];
const TAGS = ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', ...(process.env.A11Y_BEST_PRACTICE ? ['best-practice'] : [])];

/** A page once its content (not a loading state) is on screen. */
async function settled(page: Page) {
  await expect(page.locator('h1').first()).toBeVisible();
  await page.waitForLoadState('networkidle');
  await expect(page.getByRole('status', { name: /Loading/ })).toHaveCount(0);
}

async function violations(page: Page, label: string, include?: string): Promise<string[]> {
  let builder = new AxeBuilder({ page }).withTags(TAGS);
  if (include) builder = builder.include(include);
  const { violations: found } = await builder.analyze();
  return found.flatMap((v) => v.nodes.map((n) => `${label}: ${v.id} (${v.impact}) at ${n.target.join(' ')}: ${n.failureSummary?.split('\n')[1]?.trim() ?? v.help}`));
}

/** WCAG 1.4.10: the page itself must not scroll sideways. Names the widest elements if it does. */
async function sideways(page: Page, label: string): Promise<string[]> {
  return page.evaluate((label) => {
    const width = document.documentElement.clientWidth;
    if (document.documentElement.scrollWidth <= width) return [];
    const culprits = [...document.querySelectorAll<HTMLElement>('body *')]
      .filter((el) => el.getBoundingClientRect().right > width + 1 && el.closest('[data-scroll-x], .overflow-x-auto') === null)
      .slice(-3)
      .map((el) => `${el.tagName.toLowerCase()}${el.className && typeof el.className === 'string' ? '.' + el.className.trim().split(/\s+/).slice(0, 3).join('.') : ''} "${(el.textContent ?? '').trim().slice(0, 30)}"`);
    return [`${label}: scrolls sideways (${document.documentElement.scrollWidth}px wide in ${width}px): ${culprits.join(' | ')}`];
  }, label);
}

/** Visits each page (a path, or steps that reach it) at both widths and collects every violation. */
async function sweep(page: Page, pages: Array<{ name: string; open: (page: Page) => Promise<void>; dialog?: (page: Page) => Promise<void> }>) {
  const problems: string[] = [];
  for (const size of WIDTHS) {
    await page.setViewportSize({ width: size.width, height: size.height });
    for (const p of pages) {
      await p.open(page);
      await settled(page);
      problems.push(...(await violations(page, `${p.name} @${size.name}`)));
      problems.push(...(await sideways(page, `${p.name} @${size.name}`)));
      if (p.dialog) {
        await p.dialog(page);
        await expect(page.getByRole('dialog')).toBeVisible();
        problems.push(...(await violations(page, `${p.name} dialog @${size.name}`, 'dialog[open]')));
        await page.keyboard.press('Escape');
      }
    }
  }
  expect(problems, 'accessibility violations').toEqual([]);
}

const go = (path: string) => async (page: Page) => {
  await page.goto(path);
};
/** Opens a page from a link on another, for pages whose address holds a record id. */
const via = (path: string, link: RegExp) => async (page: Page) => {
  await page.goto(path);
  await page.getByRole('link', { name: link }).first().click();
  // Otherwise the old page's heading passes settled() and axe may check a page still loading.
  await page.waitForURL((url) => url.pathname !== path);
};

async function as(page: Page, who: Person) {
  await page.setViewportSize({ width: 1280, height: 800 });
  await signIn(page, who);
}

test('pages before signing in', async ({ page }) => {
  await sweep(page, [
    { name: 'sign in', open: go('/sign-in') },
    { name: 'register', open: go('/register') },
    { name: 'verify email', open: go('/verify-email') },
    { name: 'activate', open: go('/activate') },
    { name: 'not found', open: go('/no-such-page') },
    { name: 'emergency card, not valid', open: go('/emergency#not-a-card') },
  ]);
});

test('patient pages', async ({ page }) => {
  await as(page, PEOPLE.sara);
  await sweep(page, [
    { name: 'record', open: go('/patient'), dialog: (p) => p.getByRole('button', { name: /Edit contact details/ }).click() },
    { name: 'sharing', open: go('/patient/sharing'), dialog: (p) => p.getByRole('button', { name: 'Share my record' }).click() },
    { name: 'access log', open: go('/patient/access-log') },
    { name: 'prescriptions', open: go('/patient/prescriptions'), dialog: (p) => p.getByRole('button', { name: 'Change times for Paracetamol' }).click() },
    { name: 'appointments', open: go('/patient/appointments'), dialog: (p) => p.getByRole('button', { name: 'Ask for an appointment' }).click() },
    { name: 'emergency card', open: go('/patient/emergency-card'), dialog: (p) => p.getByRole('button', { name: 'Replace QR code' }).click() },
    {
      // What the QR code opens (Sara's own card, opened while signed in).
      name: 'emergency card as scanned',
      open: async (p) => {
        const card = p.waitForResponse((r) => r.request().postDataJSON()?.operationName === 'MyEmergencyCard');
        await p.goto('/patient/emergency-card');
        const token = ((await (await card).json()) as { data: { myEmergencyCard: { token: string } } }).data.myEmergencyCard.token;
        await p.goto(`/emergency#${token}`);
        await expect(p.getByRole('heading', { name: 'Emergency medical information' })).toBeVisible();
      },
    },
    { name: 'notifications', open: go('/notifications') },
  ]);
});

test('doctor pages', async ({ page }) => {
  await as(page, PEOPLE.karim);
  await sweep(page, [
    { name: 'patients', open: go('/doctor') },
    { name: 'appointments', open: go('/doctor/appointments'), dialog: (p) => p.getByRole('button', { name: 'Suggest another time' }).first().click() },
    { name: 'record', open: via('/doctor', /^Open record of Sara Ali/), dialog: (p) => p.getByRole('button', { name: 'Add a diagnosis' }).click() },
    { name: 'prescribe', open: async (p) => (await via('/doctor', /^Open record of Sara Ali/)(p), await p.getByRole('link', { name: 'Write a prescription' }).click()) },
    { name: 'issued prescriptions', open: go('/doctor/prescriptions') },
    { name: 'emergency access', open: go('/doctor/emergency') },
  ]);
});

test('pharmacy pages', async ({ page }) => {
  await as(page, PEOPLE.omar);
  await sweep(page, [
    { name: 'dispense', open: go('/pharmacy') },
    {
      name: 'dispense with an allergy alert',
      open: async (p) => {
        await p.goto('/pharmacy');
        await p.getByLabel(/^Prescription code/).fill(prescriptionCode('Ali Mostafa'));
        await p.getByRole('button', { name: 'Find', exact: true }).click();
        await expect(p.getByText(/Allergy: Acetylsalicylic acid/).first()).toBeVisible();
      },
    },
    { name: 'history', open: go('/pharmacy/history') },
  ]);
});

test('hospital staff pages', async ({ page }) => {
  await as(page, PEOPLE.mona);
  await sweep(page, [
    { name: 'intake', open: go('/hospital') },
    { name: 'appointments', open: go('/hospital/appointments'), dialog: (p) => p.getByRole('button', { name: 'Decline' }).first().click() },
    { name: 'patients', open: go('/hospital/patients') },
    { name: 'record', open: via('/hospital/patients', /^Open record of Sara Ali/), dialog: (p) => p.getByRole('button', { name: 'Record a visit' }).click() },
    { name: 'lab queue', open: go('/hospital/lab') },
    { name: 'enter results', open: via('/hospital/lab', /^Enter results/) },
  ]);
});

test('admin pages', async ({ page }) => {
  await as(page, PEOPLE.admin);
  await sweep(page, [
    { name: 'staff', open: go('/admin'), dialog: (p) => p.getByRole('button', { name: 'Manage Dr Karim Fathy' }).click() },
    { name: 'invite', open: go('/admin/invite') },
    { name: 'facilities', open: go('/admin/facilities'), dialog: (p) => p.getByRole('button', { name: 'Add hospital' }).click() },
    { name: 'audit', open: go('/admin/audit') },
    { name: 'emergency review', open: go('/admin/emergency'), dialog: (p) => p.getByRole('button', { name: 'Not justified' }).first().click() },
  ]);
});

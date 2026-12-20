import { expect, test, type Page } from '@playwright/test';
import { DEMO_PASSWORD, PEOPLE, signIn } from './support/session';

/*
 * What automated rules can't see: using the app with the keyboard alone, and pages that reflow
 * to 320 CSS pixels without scrolling sideways (WCAG 2.1.1, 2.4.1, 2.4.3, 2.4.7, 1.4.10).
 */

async function focusedName(page: Page) {
  return page.evaluate(() => {
    const el = document.activeElement as HTMLElement | null;
    return el ? `${el.tagName.toLowerCase()} ${el.getAttribute('aria-label') ?? el.textContent?.trim() ?? ''}` : '';
  });
}

test('signing in with the keyboard alone', async ({ page }) => {
  await page.goto('/sign-in');
  await page.getByLabel('Email address').focus();
  await page.keyboard.type(PEOPLE.mona.email);
  await page.keyboard.press('Tab');
  await page.keyboard.type(DEMO_PASSWORD);
  await page.keyboard.press('Enter');
  await expect(page).toHaveURL(/\/hospital$/);
});

test('the skip link goes straight to the page content, and focus is always visible', async ({ page }) => {
  await signIn(page, PEOPLE.karim);
  await page.keyboard.press('Tab');
  await expect(page.getByRole('link', { name: 'Skip to main content' })).toBeFocused();
  await page.keyboard.press('Enter');
  await page.keyboard.press('Tab');
  // The next stop is inside the page, not the navigation.
  expect(await page.evaluate(() => !!document.activeElement?.closest('main'))).toBe(true);

  // Every stop in the top bar and the page shows a focus outline.
  await page.keyboard.press('Shift+Tab');
  for (let i = 0; i < 12; i++) {
    await page.keyboard.press('Tab');
    const outlined = await page.evaluate(() => {
      const el = document.activeElement as HTMLElement | null;
      if (!el || el === document.body) return true;
      const s = getComputedStyle(el);
      return (s.outlineStyle !== 'none' && parseFloat(s.outlineWidth) > 0) || s.boxShadow !== 'none';
    });
    expect(outlined, `focus outline on ${await focusedName(page)}`).toBe(true);
  }
});

test('a dialog keeps focus inside, closes on Escape and returns focus to its button', async ({ page }) => {
  await signIn(page, PEOPLE.sara);
  await page.goto('/patient/sharing');
  const open = page.getByRole('button', { name: 'Share my record' });
  await open.focus();
  await page.keyboard.press('Enter');
  const dialog = page.getByRole('dialog', { name: 'Share my record' });
  await expect(dialog).toBeVisible();
  for (let i = 0; i < 25; i++) {
    await page.keyboard.press('Tab');
    // Past the last control, a modal dialog lets focus go to the browser's own controls (the page
    // reports <body>) and then back in; nothing behind the dialog can take focus.
    const inside = await dialog.evaluate((d) => d.contains(document.activeElement) || document.activeElement === document.body);
    expect(inside, `focus left the dialog at ${await focusedName(page)}`).toBe(true);
  }
  await page.keyboard.press('Escape');
  await expect(dialog).toBeHidden();
  await expect(open).toBeFocused();
});

test('pages reflow to 320 pixels without scrolling sideways', async ({ page }) => {
  const pages: Array<[typeof PEOPLE[keyof typeof PEOPLE], string[]]> = [
    [PEOPLE.sara, ['/patient', '/patient/appointments', '/patient/sharing', '/patient/emergency-card', '/patient/access-log', '/patient/prescriptions', '/notifications']],
    [PEOPLE.karim, ['/doctor', '/doctor/appointments', '/doctor/prescriptions', '/doctor/emergency']],
    [PEOPLE.omar, ['/pharmacy', '/pharmacy/history']],
    [PEOPLE.mona, ['/hospital', '/hospital/appointments', '/hospital/patients', '/hospital/lab']],
    [PEOPLE.admin, ['/admin', '/admin/invite', '/admin/facilities', '/admin/audit', '/admin/emergency']],
  ];
  const overflowing: string[] = [];
  for (const [who, paths] of pages) {
    await page.setViewportSize({ width: 1280, height: 800 });
    await signIn(page, who);
    await page.setViewportSize({ width: 320, height: 640 });
    for (const path of paths) {
      await page.goto(path);
      await expect(page.locator('h1').first()).toBeVisible();
      await page.waitForLoadState('networkidle');
      const extra = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
      if (extra > 0) overflowing.push(`${path} is ${extra}px too wide`);
    }
    await page.context().clearCookies();
  }
  expect(overflowing).toEqual([]);
});

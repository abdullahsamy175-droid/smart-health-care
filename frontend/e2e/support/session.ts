import { expect, type Page } from '@playwright/test';

/** Every demo account's password (backend/src/seed/demo.ts). Synthetic, development only. */
export const DEMO_PASSWORD = 'Demo-Health-2026';

export const PEOPLE = {
  admin: { email: 'admin@demo.test', name: 'Hana Mostafa', home: '/admin' },
  karim: { email: 'dr.karim@demo.test', name: 'Dr Karim Fathy', home: '/doctor' },
  tarek: { email: 'dr.tarek@demo.test', name: 'Dr Tarek Saleh', home: '/doctor' },
  mona: { email: 'mona.records@demo.test', name: 'Mona Records', home: '/hospital' },
  ahmed: { email: 'ahmed.lab@demo.test', name: 'Ahmed Lab', home: '/hospital' },
  omar: { email: 'omar.pharm@demo.test', name: 'Omar Farouk', home: '/pharmacy' },
  sara: { email: 'sara.ali@demo.test', name: 'Sara Ali', home: '/patient' },
  omarSherif: { email: 'omar.sherif@demo.test', name: 'Omar Sherif', home: '/patient' },
  mahmoud: { email: 'mahmoud.ibrahim@demo.test', name: 'Mahmoud Ibrahim', home: '/patient' },
} as const;
export type Person = (typeof PEOPLE)[keyof typeof PEOPLE];

/** Signs in through the form, as a person would, and waits for their home page. */
export async function signIn(page: Page, who: Person | { email: string; home: string }, password = DEMO_PASSWORD) {
  await page.goto('/sign-in');
  await page.getByLabel('Email address').fill(who.email);
  await page.getByLabel('Password', { exact: true }).fill(password);
  await page.getByRole('button', { name: 'Sign in', exact: true }).click();
  await expect(page).toHaveURL(new RegExp(`${who.home}$`));
}

export async function signOut(page: Page, name: string) {
  await page.getByRole('button', { name: new RegExp(`^${name} .*: account menu$`) }).click();
  await page.getByRole('menuitem', { name: 'Sign out' }).or(page.getByRole('button', { name: 'Sign out' })).click();
  await expect(page).toHaveURL(/\/sign-in/);
}

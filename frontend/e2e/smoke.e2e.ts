import { expect, test } from '@playwright/test';
import { PEOPLE, signIn, signOut } from './support/session';

test('each role signs in to its own home and out again', async ({ page }) => {
  for (const who of [PEOPLE.sara, PEOPLE.karim, PEOPLE.omar, PEOPLE.mona, PEOPLE.admin]) {
    await signIn(page, who);
    await expect(page.getByRole('main')).toBeVisible();
    await signOut(page, who.name);
    await expect(page.getByText('You’ve signed out.')).toBeVisible();
  }
});

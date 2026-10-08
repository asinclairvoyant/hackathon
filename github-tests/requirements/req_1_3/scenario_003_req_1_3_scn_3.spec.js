// ARC_BENCH_SEED: password-change-required-account.json
const { test, expect } = require('@playwright/test');

async function signIn(page, identifier, password) {
  await page.goto('/account?mode=signin');
  await page.getByLabel('Username or email', { exact: true }).fill(identifier);
  await page.getByLabel('Password', { exact: true }).fill(password);
  await page.getByRole('button', { name: 'Sign in', exact: true }).click();
}

async function openPasswordSettings(page, username) {
  await page.getByRole('button', { name: username, exact: true }).click();
  await page.getByRole('menuitem', { name: 'Settings', exact: true }).click();
  await page.getByRole('link', { name: 'Password and authentication', exact: true }).click();
}

test('REQ-1-3-SCN-3 empty current password shows the required error and keeps the original password usable', async ({ page }) => {
  await signIn(page, 'password-change-required', 'Valid-password-123!');

  await openPasswordSettings(page, 'password-change-required');

  await page.getByLabel('New password', { exact: true }).fill('Required-password-789!');
  await page.getByLabel('Confirm password', { exact: true }).fill('Required-password-789!');
  await page.getByRole('button', { name: 'Update password', exact: true }).click();

  await expect(page.getByText('Current password is required', { exact: true })).toBeVisible();

  await signIn(page, 'password-change-required@example.test', 'Valid-password-123!');
  await expect(page.getByText('password-change-required', { exact: true })).toBeVisible();
});

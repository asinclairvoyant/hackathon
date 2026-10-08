// ARC_BENCH_SEED: password-change-invalid-account.json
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

test('REQ-1-3-SCN-2 incorrect current password shows the error and keeps the original password usable', async ({ page }) => {
  await signIn(page, 'password-change-invalid', 'Valid-password-123!');

  await openPasswordSettings(page, 'password-change-invalid');

  await page.getByLabel('Current password', { exact: true }).fill('Valid-password-123!-wrong');
  await page.getByLabel('New password', { exact: true }).fill('Another-valid-password-123!');
  await page.getByLabel('Confirm password', { exact: true }).fill('does-not-match');
  await page.getByRole('button', { name: 'Update password', exact: true }).click();

  await expect(page.getByText('Current password is incorrect', { exact: true })).toBeVisible();

  await signIn(page, 'password-change-invalid@example.test', 'Valid-password-123!');
  await expect(page.getByText('password-change-invalid', { exact: true })).toBeVisible();
});

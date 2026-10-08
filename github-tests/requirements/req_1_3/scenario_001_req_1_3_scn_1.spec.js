// ARC_BENCH_SEED: password-change-success-account.json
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

test('REQ-1-3-SCN-1 change password successfully and sign in with the new password', async ({ page }) => {
  await signIn(page, 'password-change-success', 'Valid-password-123!');

  await openPasswordSettings(page, 'password-change-success');

  await page.getByLabel('Current password', { exact: true }).fill('Valid-password-123!');
  await page.getByLabel('New password', { exact: true }).fill('New-password-456!');
  await page.getByLabel('Confirm password', { exact: true }).fill('New-password-456!');
  await page.getByRole('button', { name: 'Update password', exact: true }).click();

  await expect(page.getByText('Password updated', { exact: true })).toBeVisible();

  await signIn(page, 'password-change-success@example.test', 'New-password-456!');
  await expect(page.getByText('password-change-success', { exact: true })).toBeVisible();
});

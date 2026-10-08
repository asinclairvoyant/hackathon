const { test, expect } = require('@playwright/test');

// ARC_BENCH_SEED: recovery-success-account.json

async function openResetStep(page, email) {
  await page.goto('/');
  await page.getByRole('link', { name: 'Sign in', exact: true }).click();
  await page.getByRole('link', { name: 'Forgot password', exact: true }).click();
  await page.getByLabel('Email', { exact: true }).fill(email);
  await page.getByRole('button', { name: 'Send reset link', exact: true }).click();
}

test('REQ-1-1-3: Recover Account Access Through a Verified Email - Scenario 3', async ({ page }) => {
  await openResetStep(page, 'recovery-success@example.test');

  await page.getByLabel('Verification code', { exact: true }).fill('123456');
  await page.getByLabel('New password', { exact: true }).fill('Replacement-password-456!');
  await page.getByLabel('Confirm password', { exact: true }).fill('Replacement-password-456!');
  await page.getByRole('button', { name: 'Reset password', exact: true }).click();

  await expect(page.getByText('Password updated')).toBeVisible();

  await page.goto('/');
  await page.getByRole('link', { name: 'Sign in', exact: true }).click();
  await page.getByLabel('Username or email', { exact: true }).fill('recovery-success@example.test');
  await page.getByLabel('Password', { exact: true }).fill('Replacement-password-456!');
  await page.getByRole('button', { name: 'Sign in', exact: true }).click();

  await expect(page.getByText('recovery-success').first()).toBeVisible();
});

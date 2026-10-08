// ARC_BENCH_SEED: org-owner-account.json
const { test, expect } = require('@playwright/test');

test('REQ-2-1-2-SCN-3 invalid identifier and whitespace display name show both errors and create nothing', async ({ page }) => {
  await page.goto('/');
  await expect(page.getByRole('link', { name: 'Sign in', exact: true })).toBeVisible();

  await page.getByRole('link', { name: 'Sign in', exact: true }).click();
  await page.getByLabel('Username or email', { exact: true }).fill('org-owner');
  await page.getByLabel('Password', { exact: true }).fill('Valid-password-123!');
  await page.getByRole('button', { name: 'Sign in', exact: true }).click();

  await expect(page.getByRole('button', { name: 'Account menu', exact: true })).toHaveCount(1);
  await page.getByRole('button', { name: 'Account menu', exact: true }).click();
  await page.getByRole('link', { name: 'Your organizations', exact: true }).click();
  await page.getByRole('link', { name: 'New organization', exact: true }).click();

  await page.getByLabel('Organization name', { exact: true }).fill('-invalid-organization');
  await page.getByLabel('Display name', { exact: true }).fill('   ');
  await page.getByRole('button', { name: 'Create organization', exact: true }).click();

  await expect(page.getByText('Organization name format is invalid', { exact: true })).toBeVisible();
  await expect(page.getByText('Display name is required', { exact: true })).toBeVisible();
  await expect(page.getByRole('heading', { name: /-invalid-organization/ })).toHaveCount(0);
});

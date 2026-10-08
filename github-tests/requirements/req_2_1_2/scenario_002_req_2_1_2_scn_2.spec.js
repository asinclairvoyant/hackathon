// ARC_BENCH_SEED: org-owner-acme-demo.json
const { test, expect } = require('@playwright/test');

test('REQ-2-1-2-SCN-2 duplicate organization identifier shows existing-name error and no org heading', async ({ page }) => {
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

  await page.getByLabel('Organization name', { exact: true }).fill('acme-demo');
  await page.getByRole('button', { name: 'Create organization', exact: true }).click();

  await expect(page.getByText('Organization name already exists', { exact: true })).toBeVisible();
  await expect(page.getByRole('heading', { name: /acme-demo/ })).toHaveCount(0);
});

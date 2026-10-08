// ARC_BENCH_SEED: repo-owner-account.json
const { test, expect } = require('@playwright/test');

test('REQ-3-2-1-SCN-3 empty repository name shows a required validation message', async ({ page }) => {
  await page.goto('/');
  await page.getByRole('link', { name: 'Sign in', exact: true }).click();
  await page.getByLabel('Username or email', { exact: true }).fill('repo-owner');
  await page.getByLabel('Password', { exact: true }).fill('Valid-password-123!');
  await page.getByRole('button', { name: 'Sign in', exact: true }).click();

  await page.getByRole('link', { name: 'New repository', exact: true }).click();
  await page.getByRole('button', { name: 'Create repository', exact: true }).click();

  await expect(page.getByText(/(repository name|name).*required|required.*(repository name|name)/i).first()).toBeVisible();
  await expect(page.getByRole('button', { name: 'Create repository', exact: true })).toBeVisible();
});

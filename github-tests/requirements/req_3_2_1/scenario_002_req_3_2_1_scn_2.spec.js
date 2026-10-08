// ARC_BENCH_SEED: repo-owner-personal-acme-docs.json
const { test, expect } = require('@playwright/test');

test('REQ-3-2-1-SCN-2 duplicate repository name stays on the form with a conflict message', async ({ page }) => {
  await page.goto('/');
  await page.getByRole('link', { name: 'Sign in', exact: true }).click();
  await page.getByLabel('Username or email', { exact: true }).fill('repo-owner');
  await page.getByLabel('Password', { exact: true }).fill('Valid-password-123!');
  await page.getByRole('button', { name: 'Sign in', exact: true }).click();

  await page.getByRole('link', { name: 'New repository', exact: true }).click();
  await page.getByLabel('Repository name', { exact: true }).fill('acme-docs');
  await page.getByRole('button', { name: 'Create repository', exact: true }).click();

  await expect(page.getByText(/already exists|conflict/i).first()).toBeVisible();
  await expect(page.getByRole('button', { name: 'Create repository', exact: true })).toBeVisible();
  await expect(page.getByRole('heading', { name: /acme-docs/ })).not.toBeVisible();
});

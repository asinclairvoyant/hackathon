// ARC_BENCH_SEED: alice-dev-account.json
const { test, expect } = require('@playwright/test');

test('REQ-1-1-2-SCN-4 unknown email and wrong password both show Invalid credentials', async ({ page }) => {
  await page.goto('/');
  await page.getByRole('link', { name: 'Sign in', exact: true }).click();

  await page.getByLabel('Username or email', { exact: true }).fill('unknown@example.test');
  await page.getByLabel('Password', { exact: true }).fill('Valid-password-123!');
  await page.getByRole('button', { name: 'Sign in', exact: true }).click();
  await expect(page.getByText('Invalid credentials', { exact: true })).toBeVisible();

  await page.goto('/');
  await page.getByRole('link', { name: 'Sign in', exact: true }).click();

  await page.getByLabel('Username or email', { exact: true }).fill('alice-dev');
  await page.getByLabel('Password', { exact: true }).fill('Valid-password-123!-wrong');
  await page.getByRole('button', { name: 'Sign in', exact: true }).click();
  await expect(page.getByText('Invalid credentials', { exact: true })).toBeVisible();
});

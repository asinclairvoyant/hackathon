// ARC_BENCH_SEED: alice-dev-account.json
const { test, expect } = require('@playwright/test');

test('REQ-1-1-2-SCN-2 wrong password shows the generic Invalid credentials message', async ({ page }) => {
  await page.goto('/');
  await page.getByRole('link', { name: 'Sign in', exact: true }).click();

  await page.getByLabel('Username or email', { exact: true }).fill('alice.dev@example.test');
  await page.getByLabel('Password', { exact: true }).fill('Valid-password-123!-incorrect');
  await page.getByRole('button', { name: 'Sign in', exact: true }).click();

  await expect(page.getByText('Invalid credentials', { exact: true })).toBeVisible();
});

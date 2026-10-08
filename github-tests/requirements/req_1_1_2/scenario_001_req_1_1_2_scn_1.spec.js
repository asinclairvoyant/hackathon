// ARC_BENCH_SEED: alice-dev-account.json
const { test, expect } = require('@playwright/test');

test('REQ-1-1-2-SCN-1 sign in with username and keep the session after reload', async ({ page }) => {
  await page.goto('/');

  const signInLink = page.getByRole('link', { name: 'Sign in', exact: true });
  await expect(signInLink).toHaveCount(1);
  await expect(signInLink).toBeVisible();
  await signInLink.click();

  await page.getByLabel('Username or email', { exact: true }).fill('alice-dev');
  await page.getByLabel('Password', { exact: true }).fill('Valid-password-123!');
  await page.getByRole('button', { name: 'Sign in', exact: true }).click();

  await expect(page.getByText('alice-dev', { exact: true })).toBeVisible();

  await page.reload();
  await expect(page.getByText('alice-dev', { exact: true })).toBeVisible();
});

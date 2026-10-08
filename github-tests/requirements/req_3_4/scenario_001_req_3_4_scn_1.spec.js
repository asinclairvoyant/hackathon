// ARC_BENCH_SEED: req-3-4-visibility-admin-private-repo.json
const { test, expect } = require('@playwright/test');

const ADMIN_USER = 'visibility-admin';
const PASSWORD = 'Valid-password-123!';

async function signInAsVisibilityAdmin(page) {
  await page.goto('/');
  await page.getByRole('link', { name: 'Sign in', exact: true }).click();
  await page.getByLabel('Username or email', { exact: true }).fill(ADMIN_USER);
  await page.getByLabel('Password', { exact: true }).fill(PASSWORD);
  await page.getByRole('button', { name: 'Sign in', exact: true }).click();
  await expect(page.getByRole('button', { name: 'Account menu', exact: true })).toHaveCount(1);
}

async function openVisibilityDemo(page) {
  const searchBox = page.getByRole('searchbox', { name: 'Search', exact: true });
  await searchBox.fill('visibility-demo');
  await searchBox.press('Enter');
  await page.getByRole('link', { name: 'visibility-demo', exact: true }).first().click();
  await expect(page.getByRole('heading', { name: /visibility-demo/ }).first()).toBeVisible();
}

test('REQ-3-4-SCN-1 repository administrator makes visibility-demo Public and an unauthenticated visitor can still open it', async ({ page }) => {
  await signInAsVisibilityAdmin(page);
  await openVisibilityDemo(page);

  await page.getByRole('link', { name: 'Settings', exact: true }).click();
  await page.getByRole('link', { name: 'General', exact: true }).click();
  await page.getByRole('button', { name: 'Change visibility', exact: true }).click();
  await page.getByRole('radio', { name: 'Public', exact: true }).check();
  await page.getByRole('button', { name: 'Confirm visibility', exact: true }).click();

  await openVisibilityDemo(page);
  await expect(page.getByRole('heading', { name: /visibility-demo/ }).first()).toBeVisible();
  await expect(page.getByText('Public', { exact: true }).first()).toBeVisible();

  await page.context().clearCookies();
  await page.goto('/');
  await openVisibilityDemo(page);
  await expect(page.getByRole('heading', { name: /visibility-demo/ }).first()).toBeVisible();
});

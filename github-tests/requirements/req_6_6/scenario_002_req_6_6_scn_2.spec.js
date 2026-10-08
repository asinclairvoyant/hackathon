// ARC_BENCH_SEED: req-6-6-protected-pr-viewer.json
const { test, expect } = require('@playwright/test');

test('REQ-6-6-SCN-2 pr-viewer sees the protected pull request without close or reopen controls', async ({ page }) => {
  await page.goto('/');
  await page.getByRole('link', { name: 'Sign in', exact: true }).click();
  await page.getByLabel('Username or email', { exact: true }).fill('pr-viewer');
  await page.getByLabel('Password', { exact: true }).fill('Valid-password-123!');
  await page.getByRole('button', { name: 'Sign in', exact: true }).click();
  await expect(page.getByText('pr-viewer', { exact: true })).toBeVisible();

  await page.goto('/');
  const searchBox = page.getByRole('searchbox', { name: 'Search', exact: true });
  await searchBox.fill('acme-docs');
  await searchBox.press('Enter');
  await page.getByRole('link', { name: 'acme-docs', exact: true }).first().click();
  await page.getByRole('link', { name: 'Pull requests', exact: true }).first().click();
  await page.getByRole('link', { name: 'Protected onboarding PR', exact: true }).first().click();

  await expect(
    page.getByRole('heading', { name: 'Protected onboarding PR', exact: true }),
  ).toBeVisible();
  await expect(page.getByText('Open', { exact: true }).first()).toBeVisible();

  await expect(page.getByRole('button', { name: 'Close pull request', exact: true })).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Reopen pull request', exact: true })).toHaveCount(0);
});

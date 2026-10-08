// ARC_BENCH_SEED: req-5-4-protected-issue-acme-docs.json
const { test, expect } = require('@playwright/test');

test('REQ-5-4-SCN-2 issue-viewer sees the issue detail page without close or reopen controls', async ({ page }) => {
  await page.goto('/');
  await page.getByRole('link', { name: 'Sign in', exact: true }).click();
  await page.getByLabel('Username or email', { exact: true }).fill('issue-viewer');
  await page.getByLabel('Password', { exact: true }).fill('Valid-password-123!');
  await page.getByRole('button', { name: 'Sign in', exact: true }).click();
  await expect(page.getByText('issue-viewer', { exact: true })).toBeVisible();

  await page.goto('/');
  const searchBox = page.getByRole('searchbox', { name: 'Search', exact: true });
  await searchBox.fill('acme-docs');
  await searchBox.press('Enter');
  await page.getByRole('link', { name: 'acme-docs', exact: true }).first().click();
  await page.getByRole('link', { name: 'Issues', exact: true }).first().click();
  await page.getByRole('link', { name: 'Protected onboarding issue', exact: true }).first().click();

  await expect(
    page.getByRole('heading', { name: 'Protected onboarding issue', exact: true }),
  ).toBeVisible();
  await expect(page.getByText('Open', { exact: true }).first()).toBeVisible();

  await expect(page.getByRole('button', { name: 'Close issue', exact: true })).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Reopen issue', exact: true })).toHaveCount(0);
});

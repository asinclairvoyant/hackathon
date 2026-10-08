// ARC_BENCH_SEED: req-5-3-2-labelable-issue-acme-docs.json
const { test, expect } = require('@playwright/test');

test('REQ-5-3-2-SCN-1 issue-editor applies the bug label and it persists after reload', async ({ page }) => {
  await page.goto('/');
  await page.getByRole('link', { name: 'Sign in', exact: true }).click();
  await page.getByLabel('Username or email', { exact: true }).fill('issue-editor');
  await page.getByLabel('Password', { exact: true }).fill('Valid-password-123!');
  await page.getByRole('button', { name: 'Sign in', exact: true }).click();
  await expect(page.getByText('issue-editor', { exact: true })).toBeVisible();

  await page.goto('/');
  const searchBox = page.getByRole('searchbox', { name: 'Search', exact: true });
  await searchBox.fill('acme-docs');
  await searchBox.press('Enter');
  await page.getByRole('link', { name: 'acme-docs', exact: true }).first().click();
  await page.getByRole('link', { name: 'Issues', exact: true }).first().click();
  await page.getByRole('link', { name: 'Labelable onboarding issue', exact: true }).first().click();

  await expect(
    page.getByRole('heading', { name: 'Labelable onboarding issue', exact: true }),
  ).toBeVisible();

  await page.getByRole('button', { name: 'Labels', exact: true }).click();
  await page.getByRole('option', { name: 'bug', exact: true }).click();

  await expect(page.getByText('bug', { exact: true }).first()).toBeVisible();
  await expect(page.getByText(/applied a label/).first()).toBeVisible();

  await page.reload();
  await expect(page.getByText('bug', { exact: true }).first()).toBeVisible();
});

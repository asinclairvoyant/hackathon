// ARC_BENCH_SEED: req-5-4-closable-issue-acme-docs.json
const { test, expect } = require('@playwright/test');

async function signInAsIssueEditor(page) {
  await page.goto('/');
  await page.getByRole('link', { name: 'Sign in', exact: true }).click();
  await page.getByLabel('Username or email', { exact: true }).fill('issue-editor');
  await page.getByLabel('Password', { exact: true }).fill('Valid-password-123!');
  await page.getByRole('button', { name: 'Sign in', exact: true }).click();
  await expect(page.getByText('issue-editor', { exact: true })).toBeVisible();
}

async function openClosableOnboardingIssue(page) {
  await page.goto('/');
  const searchBox = page.getByRole('searchbox', { name: 'Search', exact: true });
  await searchBox.fill('acme-docs');
  await searchBox.press('Enter');
  await page.getByRole('link', { name: 'acme-docs', exact: true }).first().click();
  await page.getByRole('link', { name: 'Issues', exact: true }).first().click();
  await page.getByRole('link', { name: 'Closable onboarding issue', exact: true }).first().click();
}

test('REQ-5-4-SCN-1 issue-editor closes and reopens the issue and the state persists after reload', async ({ page }) => {
  await signInAsIssueEditor(page);
  await openClosableOnboardingIssue(page);

  await expect(
    page.getByRole('heading', { name: 'Closable onboarding issue', exact: true }),
  ).toBeVisible();
  await expect(page.getByText('Open', { exact: true }).first()).toBeVisible();

  const closeButton = page.getByRole('button', { name: 'Close issue', exact: true });
  await expect(closeButton).toBeVisible();
  await closeButton.click();

  await expect(page.getByRole('button', { name: 'Close issue', exact: true })).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Reopen issue', exact: true })).toBeVisible();
  await expect(page.getByText('Closed', { exact: true }).first()).toBeVisible();

  const closureActivity = page.getByText(/clos/i).filter({ hasText: 'issue-editor' });
  await expect(closureActivity.first()).toBeVisible();

  await expect(
    page.getByRole('heading', { name: 'Closable onboarding issue', exact: true }),
  ).toBeVisible();

  await page.getByRole('button', { name: 'Reopen issue', exact: true }).click();

  await expect(page.getByRole('button', { name: 'Close issue', exact: true })).toBeVisible();
  await expect(page.getByText('Open', { exact: true }).first()).toBeVisible();

  await page.reload();

  await expect(page.getByText('Open', { exact: true }).first()).toBeVisible();
  await expect(page.getByRole('button', { name: 'Close issue', exact: true })).toBeVisible();
});

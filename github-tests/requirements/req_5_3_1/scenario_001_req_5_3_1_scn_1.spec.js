// ARC_BENCH_SEED: req-5-3-1-assignable-issue-acme-docs.json
const { test, expect } = require('@playwright/test');

async function signInAsIssueEditor(page) {
  await page.goto('/');
  await page.getByRole('link', { name: 'Sign in', exact: true }).click();
  await page.getByLabel('Username or email', { exact: true }).fill('issue-editor');
  await page.getByLabel('Password', { exact: true }).fill('Valid-password-123!');
  await page.getByRole('button', { name: 'Sign in', exact: true }).click();
  await expect(page.getByText('issue-editor', { exact: true })).toBeVisible();
}

async function openAssignableOnboardingIssue(page) {
  await page.goto('/');
  const searchBox = page.getByRole('searchbox', { name: 'Search', exact: true });
  await searchBox.fill('acme-docs');
  await searchBox.press('Enter');
  await page.getByRole('link', { name: 'acme-docs', exact: true }).first().click();
  await page.getByRole('link', { name: 'Issues', exact: true }).first().click();
  await page.getByRole('link', { name: 'Assignable onboarding issue', exact: true }).first().click();
}

test('REQ-5-3-1-SCN-1 assign then unassign bob-reviewer on the issue', async ({ page }) => {
  await signInAsIssueEditor(page);
  await openAssignableOnboardingIssue(page);

  await page.getByRole('button', { name: 'Assignees', exact: true }).click();
  await page.getByLabel('Search assignees', { exact: true }).fill('bob-reviewer');
  await expect(page.getByRole('option', { name: 'bob-reviewer', exact: true })).toBeVisible();
  await page.getByRole('option', { name: 'bob-reviewer', exact: true }).click();

  await expect(page.getByText('bob-reviewer', { exact: true })).toBeVisible();

  await page.reload();
  await expect(page.getByText('bob-reviewer', { exact: true })).toBeVisible();

  await page.getByRole('button', { name: 'Assignees', exact: true }).click();
  await page.getByLabel('Search assignees', { exact: true }).fill('bob-reviewer');
  await page.getByRole('option', { name: 'bob-reviewer', exact: true }).click();

  await page.reload();
  await expect(page.getByText(/assigned this issue/).first()).toBeVisible();
  await expect(page.getByText('bob-reviewer', { exact: true })).toHaveCount(0);
  await expect(page.getByText(/unassigned this issue/).first()).toBeVisible();
});

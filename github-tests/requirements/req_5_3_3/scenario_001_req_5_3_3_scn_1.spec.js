// ARC_BENCH_SEED: req-5-3-3-milestone-issue-acme-docs.json
const { test, expect } = require('@playwright/test');

async function signInAsIssueEditor(page) {
  await page.goto('/');
  await page.getByRole('link', { name: 'Sign in', exact: true }).click();
  await page.getByLabel('Username or email', { exact: true }).fill('issue-editor');
  await page.getByLabel('Password', { exact: true }).fill('Valid-password-123!');
  await page.getByRole('button', { name: 'Sign in', exact: true }).click();
  await expect(page.getByText('issue-editor', { exact: true })).toBeVisible();
}

async function openMilestoneOnboardingIssue(page) {
  await page.goto('/');
  const searchBox = page.getByRole('searchbox', { name: 'Search', exact: true });
  await searchBox.fill('acme-docs');
  await searchBox.press('Enter');
  await page.getByRole('link', { name: 'acme-docs', exact: true }).first().click();
  await page.getByRole('link', { name: 'Issues', exact: true }).first().click();
  await page.getByRole('link', { name: 'Milestone onboarding issue', exact: true }).first().click();
}

async function assignV1Milestone(page) {
  await page.getByRole('button', { name: 'Milestone', exact: true }).click();
  await page.getByRole('option', { name: 'v1.0', exact: true }).click();
}

test('REQ-5-3-3-SCN-1 assigns the v1.0 milestone to the issue', async ({ page }) => {
  await signInAsIssueEditor(page);
  await openMilestoneOnboardingIssue(page);

  await assignV1Milestone(page);

  await expect(page.getByText('v1.0', { exact: true })).toBeVisible();
  await expect(page.getByText(/set a milestone/).first()).toBeVisible();
});

test('REQ-5-3-3-SCN-1 keeps the assigned v1.0 milestone visible after reload', async ({ page }) => {
  await signInAsIssueEditor(page);
  await openMilestoneOnboardingIssue(page);

  await assignV1Milestone(page);
  await expect(page.getByText('v1.0', { exact: true })).toBeVisible();

  await page.reload();
  await expect(page.getByText('v1.0', { exact: true })).toBeVisible();
});

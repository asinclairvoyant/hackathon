// ARC_BENCH_SEED: req-5-2-2-editable-issue-acme-docs.json
const { test, expect } = require('@playwright/test');

async function signInAsIssueEditor(page) {
  await page.goto('/');
  await page.getByRole('link', { name: 'Sign in', exact: true }).click();
  await page.getByLabel('Username or email', { exact: true }).fill('issue-editor');
  await page.getByLabel('Password', { exact: true }).fill('Valid-password-123!');
  await page.getByRole('button', { name: 'Sign in', exact: true }).click();
  await expect(page.getByText('issue-editor', { exact: true })).toBeVisible();
}

async function openEditableOnboardingIssue(page) {
  await page.goto('/');
  const searchBox = page.getByRole('searchbox', { name: 'Search', exact: true });
  await searchBox.fill('acme-docs');
  await searchBox.press('Enter');
  await page.getByRole('link', { name: 'acme-docs', exact: true }).first().click();
  await page.getByRole('link', { name: 'Issues', exact: true }).first().click();
  await page.getByRole('link', { name: 'Editable onboarding issue', exact: true }).first().click();
}

test('REQ-5-2-2-SCN-1 edited title and description persist after reload', async ({ page }) => {
  const newTitle = `Onboarding polish ${Date.now()}`;
  const newDescription = `Unique updated description ${Date.now()} ${Math.random().toString(36).slice(2, 8)}`;

  await signInAsIssueEditor(page);
  await openEditableOnboardingIssue(page);

  await page.getByRole('button', { name: 'Edit issue title', exact: true }).click();
  await page.getByLabel('Issue title', { exact: true }).fill(newTitle);
  await page.getByRole('button', { name: 'Save issue title', exact: true }).click();

  await page.getByRole('button', { name: 'Edit issue description', exact: true }).click();
  await page.getByLabel('Issue description', { exact: true }).fill(newDescription);
  await page.getByRole('button', { name: 'Save issue description', exact: true }).click();

  await page.reload();

  await expect(page.getByRole('heading', { name: newTitle, exact: true })).toBeVisible();
  await expect(page.getByText(newDescription, { exact: true }).first()).toBeVisible();
  await expect(page.getByText(/edited this issue/).first()).toBeVisible();
});

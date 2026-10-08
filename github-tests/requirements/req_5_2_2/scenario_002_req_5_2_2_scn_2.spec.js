// ARC_BENCH_SEED: req-5-2-2-original-issue-title-acme-docs.json
const { test, expect } = require('@playwright/test');

async function signInAsIssueEditor(page) {
  await page.goto('/');
  await page.getByRole('link', { name: 'Sign in', exact: true }).click();
  await page.getByLabel('Username or email', { exact: true }).fill('issue-editor');
  await page.getByLabel('Password', { exact: true }).fill('Valid-password-123!');
  await page.getByRole('button', { name: 'Sign in', exact: true }).click();
  await expect(page.getByText('issue-editor', { exact: true })).toBeVisible();
}

async function openOriginalIssueTitle(page) {
  await page.goto('/');
  const searchBox = page.getByRole('searchbox', { name: 'Search', exact: true });
  await searchBox.fill('acme-docs');
  await searchBox.press('Enter');
  await page.getByRole('link', { name: 'acme-docs', exact: true }).first().click();
  await page.getByRole('link', { name: 'Issues', exact: true }).first().click();
  await page.getByRole('link', { name: 'Original issue title', exact: true }).first().click();
}

test('REQ-5-2-2-SCN-2 empty title edit is rejected and the original heading survives reload', async ({ page }) => {
  await signInAsIssueEditor(page);
  await openOriginalIssueTitle(page);

  await page.getByRole('button', { name: 'Edit issue title', exact: true }).click();
  await page.getByLabel('Issue title', { exact: true }).fill('   ');
  await page.getByRole('button', { name: 'Save issue title', exact: true }).click();

  const titleValidationMessage = page.getByText(/title.{0,60}(required|empty)|(required|empty).{0,60}title/i);
  await expect(titleValidationMessage.first()).toBeVisible();

  await page.reload();
  await expect(page.getByRole('heading', { name: 'Original issue title', exact: true })).toBeVisible();
});

// ARC_BENCH_SEED: req-6-3-4-change-request-onboarding-pr-acme-docs.json
const { test, expect } = require('@playwright/test');

const REVIEWER_USER = 'pr-reviewer';
const PASSWORD = 'Valid-password-123!';
const PR_TITLE = 'Change request onboarding PR';
const SUMMARY = `Please add tests for the search index path ${Date.now()}`;

async function signInAsReviewer(page) {
  await page.goto('/');
  await page.getByRole('link', { name: 'Sign in', exact: true }).click();
  await page.getByLabel('Username or email', { exact: true }).fill(REVIEWER_USER);
  await page.getByLabel('Password', { exact: true }).fill(PASSWORD);
  await page.getByRole('button', { name: 'Sign in', exact: true }).click();
  await expect(page.getByText(REVIEWER_USER, { exact: true })).toBeVisible();
}

async function openChangeRequestPrFilesChanged(page) {
  await page.goto('/');
  const searchBox = page.getByRole('searchbox', { name: 'Search', exact: true });
  await searchBox.fill('acme-docs');
  await searchBox.press('Enter');
  await page.getByRole('link', { name: 'acme-docs', exact: true }).first().click();
  await expect(page.getByRole('heading', { name: /acme-docs/ }).first()).toBeVisible();

  await page.getByRole('link', { name: 'Pull requests', exact: true }).first().click();
  await page.getByRole('link', { name: PR_TITLE, exact: true }).click();
  await expect(page.getByRole('heading', { name: PR_TITLE, exact: true })).toBeVisible();
  await page.getByRole('link', { name: 'Files changed', exact: true }).click();
}

test('REQ-6-3-4-SCN-2 reviewer requests changes with an exact summary that persists after reload', async ({ page }) => {
  await signInAsReviewer(page);
  await openChangeRequestPrFilesChanged(page);

  await page.getByRole('button', { name: 'Review changes', exact: true }).click();

  const reviewForm = page.locator('form').filter({
    has: page.getByRole('radio', { name: 'Request changes', exact: true }),
  });
  const summaryField = reviewForm.getByRole('textbox');
  await expect(summaryField).toBeVisible();
  await summaryField.fill(SUMMARY);

  const requestChangesRadio = page.getByRole('radio', { name: 'Request changes', exact: true });
  await expect(requestChangesRadio).toBeVisible();
  await requestChangesRadio.check();
  await page.getByRole('button', { name: 'Submit review', exact: true }).click();

  await expect(
    page.getByText('Changes requested', { exact: true }).filter({ visible: true }).first(),
  ).toBeVisible();
  await expect(
    page.getByText(SUMMARY, { exact: true }).filter({ visible: true }).first(),
  ).toBeVisible();

  await page.reload();
  await expect(
    page.getByText('Changes requested', { exact: true }).filter({ visible: true }).first(),
  ).toBeVisible();
  await expect(
    page.getByText(SUMMARY, { exact: true }).filter({ visible: true }).first(),
  ).toBeVisible();
});

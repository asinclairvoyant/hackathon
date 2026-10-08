// ARC_BENCH_SEED: req-6-3-3-reviewable-onboarding-pr-acme-docs.json
const { test, expect } = require('@playwright/test');

const REVIEWER_USER = 'pr-reviewer';
const PASSWORD = 'Valid-password-123!';
const PR_TITLE = 'Reviewable onboarding PR';

async function signInAsReviewer(page) {
  await page.goto('/');
  await page.getByRole('link', { name: 'Sign in', exact: true }).click();
  await page.getByLabel('Username or email', { exact: true }).fill(REVIEWER_USER);
  await page.getByLabel('Password', { exact: true }).fill(PASSWORD);
  await page.getByRole('button', { name: 'Sign in', exact: true }).click();
  await expect(page.getByText(REVIEWER_USER, { exact: true })).toBeVisible();
}

async function openReviewablePrFilesChanged(page) {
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

test('REQ-6-3-4-SCN-1 reviewer approves the reviewable PR and sees Approved status', async ({ page }) => {
  await signInAsReviewer(page);
  await openReviewablePrFilesChanged(page);

  await page.getByRole('button', { name: 'Review changes', exact: true }).click();

  const approveRadio = page.getByRole('radio', { name: 'Approve', exact: true });
  await expect(approveRadio).toBeVisible();
  await approveRadio.check();
  await page.getByRole('button', { name: 'Submit review', exact: true }).click();

  await expect(
    page.getByText('Approved', { exact: true }).filter({ visible: true }).first(),
  ).toBeVisible();
});

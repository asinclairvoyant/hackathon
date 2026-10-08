// ARC_BENCH_SEED: req-6-3-3-pending-review-onboarding-pr-acme-docs.json
const { test, expect } = require('@playwright/test');

async function signInAsPrReviewer(page) {
  await page.goto('/');
  await page.getByRole('link', { name: 'Sign in', exact: true }).click();
  await page.getByLabel('Username or email', { exact: true }).fill('pr-reviewer@example.test');
  await page.getByLabel('Password', { exact: true }).fill('Valid-password-123!');
  await page.getByRole('button', { name: 'Sign in', exact: true }).click();
  await expect(page.getByText('pr-reviewer', { exact: true }).first()).toBeVisible();
}

async function openPendingReviewPrFilesChanged(page) {
  await page.goto('/');
  const searchBox = page.getByRole('searchbox', { name: 'Search', exact: true });
  await searchBox.fill('acme-docs');
  await searchBox.press('Enter');
  await page.getByRole('link', { name: 'acme-docs', exact: true }).first().click();
  await page.getByRole('link', { name: 'Pull requests', exact: true }).click();
  await page.getByRole('link', { name: 'Pending review onboarding PR', exact: true }).click();
  await page.getByRole('link', { name: 'Files changed', exact: true }).click();
}

test('REQ-6-3-3-SCN-2 reviewer starts a review on the first changed line and the pending review text persists after reload', async ({ page }) => {
  const commentText = `Pending onboarding review comment ${Date.now()}`;

  await signInAsPrReviewer(page);
  await openPendingReviewPrFilesChanged(page);

  await expect(
    page.getByRole('heading', { name: 'Pending review onboarding PR', exact: true }),
  ).toBeVisible();

  const addComment = page.getByRole('button', { name: 'Add comment', exact: true }).first();
  await expect(addComment).toBeVisible();
  await addComment.click();

  const commentEditor = page.getByLabel('Comment', { exact: true });
  await expect(commentEditor).toBeVisible();
  await commentEditor.fill(commentText);

  await page.getByRole('button', { name: 'Start a review', exact: true }).click();

  await expect(page.getByText(commentText, { exact: true }).first()).toBeVisible();
  await expect(page.getByText('Pending review', { exact: true }).first()).toBeVisible();

  await page.reload();
  await expect(page.getByText('Pending review', { exact: true }).first()).toBeVisible();
  await expect(page.getByText(commentText, { exact: true }).first()).toBeVisible();
});

// ARC_BENCH_SEED: req-6-4-reviewer-request-onboarding-pr-acme-docs.json
const { test, expect } = require('@playwright/test');

async function signInAsPrAuthor(page) {
  await page.goto('/');
  await page.getByRole('link', { name: 'Sign in', exact: true }).click();
  await page.getByLabel('Username or email', { exact: true }).fill('pr-author@example.test');
  await page.getByLabel('Password', { exact: true }).fill('Valid-password-123!');
  await page.getByRole('button', { name: 'Sign in', exact: true }).click();
  await expect(page.getByText('pr-author', { exact: true }).first()).toBeVisible();
}

async function openReviewerRequestPr(page) {
  await page.goto('/');
  const searchBox = page.getByRole('searchbox', { name: 'Search', exact: true });
  await searchBox.fill('acme-docs');
  await searchBox.press('Enter');
  await page.getByRole('link', { name: 'acme-docs', exact: true }).first().click();
  await page.getByRole('link', { name: 'Pull requests', exact: true }).click();
  await page.getByRole('link', { name: 'Reviewer request onboarding PR', exact: true }).click();
}

test('REQ-6-4-SCN-1 author requests bob-reviewer as a reviewer and then removes the request', async ({ page }) => {
  await signInAsPrAuthor(page);
  await openReviewerRequestPr(page);

  await expect(
    page.getByRole('heading', { name: 'Reviewer request onboarding PR', exact: true }),
  ).toBeVisible();

  await page.getByRole('button', { name: 'Reviewers', exact: true }).click();
  const reviewerSearch = page.getByLabel('Search', { exact: true });
  await reviewerSearch.fill('bob-reviewer');
  await expect(page.getByRole('option', { name: 'bob-reviewer', exact: true })).toBeVisible();
  await page.getByRole('option', { name: 'bob-reviewer', exact: true }).click();

  await expect(page.getByText('bob-reviewer', { exact: true })).toBeVisible();

  await page.reload();
  await expect(page.getByText('bob-reviewer', { exact: true })).toBeVisible();

  await page.getByRole('button', { name: 'Remove bob-reviewer', exact: true }).click();
  await expect(page.getByText('bob-reviewer', { exact: true })).toHaveCount(0);
});

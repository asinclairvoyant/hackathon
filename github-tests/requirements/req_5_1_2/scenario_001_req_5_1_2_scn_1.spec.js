// ARC_BENCH_SEED: req-5-1-2-open-issue-discussion-acme-docs.json
const { test, expect } = require('@playwright/test');

async function openImproveOnboardingIssue(page) {
  await page.goto('/');

  const searchBox = page.getByRole('searchbox', { name: 'Search', exact: true });
  await searchBox.fill('acme-docs');
  await searchBox.press('Enter');

  await page.getByRole('link', { name: 'acme-docs', exact: true }).first().click();
  await page.getByRole('link', { name: 'Issues', exact: true }).first().click();
  await page.getByRole('link', { name: 'Improve onboarding', exact: true }).first().click();
}

test('REQ-5-1-2-SCN-1 visitor opens the issue entry and sees heading, description, status, and discussion', async ({ page }) => {
  await openImproveOnboardingIssue(page);

  await expect(page.getByRole('heading', { name: 'Improve onboarding', exact: true })).toBeVisible();
  await expect(page.getByText('Describe the onboarding improvement.', { exact: true }).first()).toBeVisible();
  await expect(page.getByText('Open', { exact: true }).first()).toBeVisible();
  await expect(page.getByText('Please share your onboarding improvement suggestions here.', { exact: true }).first()).toBeVisible();
});

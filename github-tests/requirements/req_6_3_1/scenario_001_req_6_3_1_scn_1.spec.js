// ARC_BENCH_SEED: req-6-3-1-overview-pr-acme-docs.json
const { test, expect } = require('@playwright/test');

async function openOverviewOnboardingPr(page) {
  await page.goto('/');
  const searchBox = page.getByRole('searchbox', { name: 'Search', exact: true });
  await searchBox.fill('acme-docs');
  await searchBox.press('Enter');
  const repoLink = page.getByRole('link', { name: 'acme-docs', exact: true }).first();
  await expect(repoLink).toBeVisible();
  await repoLink.click();
  const pullsLink = page.getByRole('link', { name: 'Pull requests', exact: true });
  await expect(pullsLink).toBeVisible();
  await pullsLink.click();
  const prLink = page.getByRole('link', { name: 'Overview onboarding PR', exact: true });
  await expect(prLink).toBeVisible();
  await prLink.click();
}

test('REQ-6-3-1-SCN-1 visitor sees the exact PR heading, commit information on Commits, and a changed-files summary on Files changed', async ({ page }) => {
  await openOverviewOnboardingPr(page);

  await expect(
    page.getByRole('heading', { name: 'Overview onboarding PR', exact: true }),
  ).toBeVisible();

  await page.getByRole('link', { name: 'Commits', exact: true }).click();
  await expect(page.getByText('Add overview onboarding guide').first()).toBeVisible();

  await page.getByRole('link', { name: 'Files changed', exact: true }).click();
  await expect(
    page.getByRole('heading', { name: 'Overview onboarding PR', exact: true }),
  ).toBeVisible();
  await expect(page.getByText('onboarding.md').first()).toBeVisible();
});

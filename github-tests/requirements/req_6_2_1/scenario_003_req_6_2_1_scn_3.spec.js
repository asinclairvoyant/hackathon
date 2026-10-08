// ARC_BENCH_SEED: req-6-2-1-open-pr-acme-docs.json
const { test, expect } = require('@playwright/test');

test('REQ-6-2-1-SCN-3 the Improve onboarding pull request link is found again after returning home', async ({ page }) => {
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

  await page.getByRole('link', { name: 'Open', exact: true }).click();
  await expect(
    page.getByRole('link', { name: 'Improve onboarding', exact: true }),
  ).toBeVisible();

  await page.goto('/');

  const reopenedSearchBox = page.getByRole('searchbox', { name: 'Search', exact: true });
  await reopenedSearchBox.fill('acme-docs');
  await reopenedSearchBox.press('Enter');

  const reopenedRepoLink = page.getByRole('link', { name: 'acme-docs', exact: true }).first();
  await expect(reopenedRepoLink).toBeVisible();
  await reopenedRepoLink.click();

  const reopenedPullsLink = page.getByRole('link', { name: 'Pull requests', exact: true });
  await expect(reopenedPullsLink).toBeVisible();
  await reopenedPullsLink.click();

  await page.getByRole('link', { name: 'Open', exact: true }).click();
  await expect(
    page.getByRole('link', { name: 'Improve onboarding', exact: true }),
  ).toBeVisible();
});

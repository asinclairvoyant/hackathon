// ARC_BENCH_SEED: req-5-1-1-open-and-closed-issues.json
const { test, expect } = require('@playwright/test');

test('REQ-5-1-1-SCN-2 visitor filters the Closed issue and excludes the Open issue', async ({ page }) => {
  await page.goto('/');

  const searchBox = page.getByRole('searchbox', { name: 'Search', exact: true });
  await searchBox.fill('acme-docs');
  await searchBox.press('Enter');

  const resultLink = page.getByRole('link', { name: 'acme-docs', exact: true }).first();
  await expect(resultLink).toBeVisible();
  await resultLink.click();

  const issuesLink = page.getByRole('link', { name: 'Issues', exact: true });
  await expect(issuesLink).toBeVisible();
  await issuesLink.click();

  await page.getByRole('link', { name: 'Closed', exact: true }).click();

  const issuesSearch = page.getByRole('searchbox', { name: 'Search issues', exact: true });
  await issuesSearch.fill('Legacy welcome text');

  await expect(page.getByRole('link', { name: 'Legacy welcome text', exact: true })).toBeVisible();
  await expect(page.getByRole('link', { name: 'Improve onboarding', exact: true })).toHaveCount(0);
});

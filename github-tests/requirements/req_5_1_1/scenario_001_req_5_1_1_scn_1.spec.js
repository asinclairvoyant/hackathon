// ARC_BENCH_SEED: req-5-1-1-open-issue-only.json
const { test, expect } = require('@playwright/test');

test('REQ-5-1-1-SCN-1 visitor filters the Open issue and it remains visible after reload', async ({ page }) => {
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

  await page.getByRole('link', { name: 'Open', exact: true }).click();

  const issuesSearch = page.getByRole('searchbox', { name: 'Search issues', exact: true });
  await issuesSearch.fill('Improve onboarding');

  const openIssueLink = page.getByRole('link', { name: 'Improve onboarding', exact: true });
  await expect(openIssueLink).toBeVisible();

  await page.reload();
  await expect(page.getByRole('link', { name: 'Improve onboarding', exact: true })).toBeVisible();
});

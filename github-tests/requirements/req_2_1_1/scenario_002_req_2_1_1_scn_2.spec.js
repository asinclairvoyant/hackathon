// ARC_BENCH_SEED: acme-demo-org-repos.json
const { test, expect } = require('@playwright/test');

test('REQ-2-1-1-SCN-2 filtering by a private repository name does not expose its link to a visitor', async ({ page }) => {
  await page.goto('/');

  await page.getByRole('link', { name: 'Acme Demo', exact: true }).click();
  await page.getByRole('link', { name: 'Repositories', exact: true }).first().click();
  await page.getByLabel('Find a repository', { exact: true }).fill('secret-research');

  await expect(page.getByRole('link', { name: 'secret-research', exact: true })).toHaveCount(0);
});

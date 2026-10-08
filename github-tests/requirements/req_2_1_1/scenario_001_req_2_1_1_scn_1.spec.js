// ARC_BENCH_SEED: acme-demo-org-repos.json
const { test, expect } = require('@playwright/test');

test('REQ-2-1-1-SCN-1 visitor opens a public organization repository and returns to the repository list', async ({ page }) => {
  await page.goto('/');

  await page.getByRole('link', { name: 'Acme Demo', exact: true }).click();
  await page.getByRole('link', { name: 'Repositories', exact: true }).first().click();
  await page.getByLabel('Find a repository', { exact: true }).fill('acme-docs');
  await page.getByRole('link', { name: 'acme-docs', exact: true }).first().click();

  await expect(page.getByRole('heading', { name: /acme-docs/ })).toBeVisible();

  await page.getByRole('link', { name: 'Acme Demo', exact: true }).click();
  await page.getByRole('link', { name: 'Repositories', exact: true }).first().click();
  await expect(page.getByRole('link', { name: 'acme-docs', exact: true })).toBeVisible();
});

// ARC_BENCH_SEED: acme-docs-src-readme-browse.json
const { test, expect } = require('@playwright/test');

async function openAcmeDocs(page) {
  await page.goto('/');

  const searchBox = page.getByRole('searchbox', { name: 'Search', exact: true });
  await searchBox.fill('acme-docs');
  await searchBox.press('Enter');

  const repoLink = page.getByRole('link', { name: 'acme-docs', exact: true }).first();
  await expect(repoLink).toBeVisible();
  await repoLink.click();

  await expect(page.getByRole('heading', { name: /acme-docs/ }).first()).toBeVisible();
}

test('REQ-4-2-3-SCN-2 visitor sees no code results and the retained query for no-such-token', async ({ page }) => {
  await openAcmeDocs(page);

  const repoSearchBox = page.getByRole('searchbox', { name: 'Search', exact: true });
  await repoSearchBox.fill('no-such-token');
  await repoSearchBox.press('Enter');

  await page.getByRole('tab', { name: 'Code', exact: true }).click();

  await expect(page.getByText(/no[- ]?code[- ]?results/i).first()).toBeVisible();
  await expect(page.getByRole('searchbox', { name: 'Search', exact: true })).toHaveValue('no-such-token');
});

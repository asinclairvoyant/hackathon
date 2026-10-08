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

test('REQ-4-2-3-SCN-1 visitor searches acme-docs code and opens the matching README.md result', async ({ page }) => {
  await openAcmeDocs(page);

  const repoSearchBox = page.getByRole('searchbox', { name: 'Search', exact: true });
  await repoSearchBox.fill('search flow');
  await repoSearchBox.press('Enter');

  await page.getByRole('tab', { name: 'Code', exact: true }).click();

  const readmeResult = page.getByRole('link', { name: 'README.md', exact: true }).first();
  await expect(readmeResult).toBeVisible();
  await readmeResult.click();

  await expect(page.getByText('search flow').first()).toBeVisible();
});

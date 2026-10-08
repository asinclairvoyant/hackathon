// ARC_BENCH_SEED: acme-docs-src-readme-browse.json
const { test, expect } = require('@playwright/test');

async function openAcmeDocsCodePage(page) {
  await page.goto('/');

  const searchBox = page.getByRole('searchbox', { name: 'Search', exact: true });
  await searchBox.fill('acme-docs');
  await searchBox.press('Enter');

  await page.getByRole('link', { name: 'acme-docs', exact: true }).first().click();
  await expect(page.getByRole('heading', { name: /acme-docs/ }).first()).toBeVisible();

  await page.getByRole('link', { name: 'Code', exact: true }).first().click();
}

test('REQ-4-1-SCN-1 visitor opens README.md from the src directory and keeps its content after reload', async ({ page }) => {
  await openAcmeDocsCodePage(page);

  await page.getByRole('link', { name: 'src', exact: true }).first().click();
  await page.getByRole('link', { name: 'README.md', exact: true }).first().click();

  await expect(page.getByText('README.md').first()).toBeVisible();
  await expect(page.getByText('Document search flow').first()).toBeVisible();

  await page.reload();

  await expect(page.getByText('README.md').first()).toBeVisible();
  await expect(page.getByText('Document search flow').first()).toBeVisible();
});

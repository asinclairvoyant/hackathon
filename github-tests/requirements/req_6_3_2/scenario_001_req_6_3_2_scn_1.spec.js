// ARC_BENCH_SEED: req-6-3-2-public-onboarding-pr-acme-docs.json
const { test, expect } = require('@playwright/test');

const PR_TITLE = 'Public onboarding PR';

async function openPublicOnboardingPr(page) {
  await page.goto('/');
  const searchBox = page.getByRole('searchbox', { name: 'Search', exact: true });
  await searchBox.fill('acme-docs');
  await searchBox.press('Enter');
  await page.getByRole('link', { name: 'acme-docs', exact: true }).first().click();
  await expect(page.getByRole('heading', { name: /acme-docs/ }).first()).toBeVisible();

  await page.getByRole('link', { name: 'Pull requests', exact: true }).first().click();
  await page.getByRole('link', { name: PR_TITLE, exact: true }).click();
  await expect(page.getByRole('heading', { name: PR_TITLE, exact: true })).toBeVisible();
}

test('REQ-6-3-2-SCN-1 visitor opens the public onboarding PR and sees the changed file and aggregate diff summary on Files changed', async ({ page }) => {
  await openPublicOnboardingPr(page);

  await page.getByRole('link', { name: 'Files changed', exact: true }).click();

  await expect(
    page.getByText('src/search.ts', { exact: true }).filter({ visible: true }).first(),
  ).toBeVisible();

  await expect(
    page.getByText(/additions?|\+\d+/i).filter({ visible: true }).first(),
  ).toBeVisible();
  await expect(
    page.getByText(/deletions?|[−-]\d+/i).filter({ visible: true }).first(),
  ).toBeVisible();
});

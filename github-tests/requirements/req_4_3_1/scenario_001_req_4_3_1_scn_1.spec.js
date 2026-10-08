// ARC_BENCH_SEED: branch-switch-demo-branches.json
const { test, expect } = require('@playwright/test');

async function openBranchSwitchDemoCodePage(page) {
  await page.goto('/');

  const searchBox = page.getByRole('searchbox', { name: 'Search', exact: true });
  await searchBox.fill('branch-switch-demo');
  await searchBox.press('Enter');

  const resultLink = page.getByRole('link', { name: 'branch-switch-demo', exact: true }).first();
  await expect(resultLink).toBeVisible();
  await resultLink.click();

  const codeLink = page.getByRole('link', { name: 'Code', exact: true }).first();
  await expect(codeLink).toBeVisible();
  await codeLink.click();
}

test('REQ-4-3-1-SCN-1 visitor switches from main to feature-search and sees the main-only.md file link', async ({ page }) => {
  await openBranchSwitchDemoCodePage(page);

  const branchButton = page.getByRole('button', { name: 'Branch main', exact: true });
  await expect(branchButton).toBeVisible();
  await expect(page.getByRole('link', { name: 'main-only.md', exact: true })).not.toBeVisible();

  await branchButton.click();

  const findBranch = page.getByLabel('Find branch', { exact: true });
  await findBranch.fill('feature-search');

  const featureOption = page.getByRole('option', { name: 'feature-search', exact: true });
  await expect(featureOption).toBeVisible();
  await featureOption.click();

  await expect(page.getByRole('button', { name: 'Branch feature-search', exact: true })).toBeVisible();
  await expect(page.getByRole('link', { name: 'main-only.md', exact: true })).toBeVisible();
});

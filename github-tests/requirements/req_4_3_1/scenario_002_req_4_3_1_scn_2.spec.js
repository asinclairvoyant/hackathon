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

test('REQ-4-3-1-SCN-2 unmatched branch query leaves the selector on main after Escape and reload', async ({ page }) => {
  await openBranchSwitchDemoCodePage(page);

  const branchButton = page.getByRole('button', { name: 'Branch main', exact: true });
  await expect(branchButton).toBeVisible();
  await branchButton.click();

  const findBranch = page.getByLabel('Find branch', { exact: true });
  await findBranch.fill('missing-branch');

  await expect(page.getByText('No matching branch', { exact: true })).toBeVisible();

  await page.keyboard.press('Escape');

  await expect(page.getByRole('button', { name: 'Branch main', exact: true })).toBeVisible();
  await expect(page.getByLabel('Find branch', { exact: true })).not.toBeVisible();

  await page.reload();

  await expect(page.getByRole('button', { name: 'Branch main', exact: true })).toBeVisible();
});

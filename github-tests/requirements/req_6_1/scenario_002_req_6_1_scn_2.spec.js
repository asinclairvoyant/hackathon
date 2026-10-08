// ARC_BENCH_SEED: req-6-1-protection-viewer-demo.json
const { test, expect } = require('@playwright/test');

const VIEWER_USER = 'protection-viewer';
const PASSWORD = 'Valid-password-123!';

async function signInAsViewer(page) {
  await page.goto('/');
  await page.getByRole('link', { name: 'Sign in', exact: true }).click();
  await page.getByLabel('Username or email', { exact: true }).fill(VIEWER_USER);
  await page.getByLabel('Password', { exact: true }).fill(PASSWORD);
  await page.getByRole('button', { name: 'Sign in', exact: true }).click();
  await expect(page.getByRole('button', { name: 'Account menu', exact: true })).toHaveCount(1);
}

async function openBranchProtectionDemo(page) {
  const searchBox = page.getByRole('searchbox', { name: 'Search', exact: true });
  await searchBox.fill('branch-protection-demo');
  await searchBox.press('Enter');
  const resultLink = page.getByRole('link', { name: 'branch-protection-demo', exact: true }).first();
  await expect(resultLink).toBeVisible();
  await resultLink.click();
  await expect(page.getByRole('heading', { name: /branch-protection-demo/ }).first()).toBeVisible();
}

test('REQ-6-1-SCN-2 non-admin viewer does not see the Add branch protection rule button', async ({ page }) => {
  await signInAsViewer(page);
  await openBranchProtectionDemo(page);

  const settingsLink = page.getByRole('link', { name: 'Settings', exact: true });
  if (await settingsLink.first().isVisible()) {
    await settingsLink.first().click();
    const branchesLink = page.getByRole('link', { name: 'Branches', exact: true });
    if (await branchesLink.first().isVisible()) {
      await branchesLink.first().click();
    }
  }

  await expect(page.getByRole('button', { name: 'Add branch protection rule', exact: true })).toHaveCount(0);
});

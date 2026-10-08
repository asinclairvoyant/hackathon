// ARC_BENCH_SEED: default-branch-demo-admin-viewer.json
const { test, expect } = require('@playwright/test');

const VIEWER_USER = 'default-branch-viewer';
const PASSWORD = 'Valid-password-123!';

async function signInAsViewer(page) {
  await page.goto('/');
  await page.getByRole('link', { name: 'Sign in', exact: true }).click();
  await page.getByLabel('Username or email', { exact: true }).fill(VIEWER_USER);
  await page.getByLabel('Password', { exact: true }).fill(PASSWORD);
  await page.getByRole('button', { name: 'Sign in', exact: true }).click();
  await expect(page.getByRole('button', { name: 'Account menu', exact: true })).toHaveCount(1);
}

async function openDefaultBranchDemo(page) {
  const searchBox = page.getByRole('searchbox', { name: 'Search', exact: true });
  await searchBox.fill('default-branch-demo');
  await searchBox.press('Enter');
  const resultLink = page.getByRole('link', { name: 'default-branch-demo', exact: true }).first();
  await expect(resultLink).toBeVisible();
  await resultLink.click();
  await expect(page.getByRole('heading', { name: /default-branch-demo/ }).first()).toBeVisible();
}

test('REQ-4-3-3-SCN-2 non-administrator viewer gets no Default branch combobox and no actionable update button', async ({ page }) => {
  await signInAsViewer(page);
  await openDefaultBranchDemo(page);

  const settingsLink = page.getByRole('link', { name: 'Settings', exact: true });
  if (await settingsLink.first().isVisible()) {
    await settingsLink.first().click();
    const branchesLink = page.getByRole('link', { name: 'Branches', exact: true });
    if (await branchesLink.first().isVisible()) {
      await branchesLink.first().click();
    }
  }

  await expect(page.getByRole('combobox', { name: 'Default branch', exact: true })).toHaveCount(0);

  const updateDefaultBranch = page.getByRole('button', { name: 'Update default branch', exact: true });
  if (await updateDefaultBranch.count() > 0) {
    await expect(updateDefaultBranch.first()).toBeDisabled();
  }
  const update = page.getByRole('button', { name: 'Update', exact: true });
  if (await update.count() > 0) {
    await expect(update.first()).toBeDisabled();
  }
});

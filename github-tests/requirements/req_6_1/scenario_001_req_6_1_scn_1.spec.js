// ARC_BENCH_SEED: req-6-1-protection-admin-demo.json
const { test, expect } = require('@playwright/test');

const ADMIN_USER = 'protection-admin';
const PASSWORD = 'Valid-password-123!';

async function signInAsAdmin(page) {
  await page.goto('/');
  await page.getByRole('link', { name: 'Sign in', exact: true }).click();
  await page.getByLabel('Username or email', { exact: true }).fill(ADMIN_USER);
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

async function openBranchesSettings(page) {
  await page.getByRole('link', { name: 'Settings', exact: true }).click();
  await page.getByRole('link', { name: 'Branches', exact: true }).click();
}

test('REQ-6-1-SCN-1 administrator creates a branch protection rule for main with one approval and the test status check', async ({ page }) => {
  await signInAsAdmin(page);
  await openBranchProtectionDemo(page);
  await openBranchesSettings(page);

  const addRuleButton = page.getByRole('button', { name: 'Add branch protection rule', exact: true });
  await expect(addRuleButton).toBeVisible();
  await addRuleButton.click();

  await page.getByLabel('Branch name pattern', { exact: true }).fill('main');
  await page.getByRole('checkbox', { name: 'Require 1 approval', exact: true }).check();
  await page.getByRole('checkbox', { name: 'Require status check test', exact: true }).check();

  const createButton = page.getByRole('button', { name: /^(Create|Save changes)$/ }).first();
  await expect(createButton).toBeEnabled();
  await createButton.click();

  await page.reload();

  await expect(page.getByText('main', { exact: true }).filter({ visible: true }).first()).toBeVisible();
  await expect(page.getByText(/1 approval/).filter({ visible: true }).first()).toBeVisible();
  await expect(page.getByText(/test/).filter({ visible: true }).first()).toBeVisible();
});

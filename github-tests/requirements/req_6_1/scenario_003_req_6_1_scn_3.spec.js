// ARC_BENCH_SEED: req-6-1-protection-status-pr-demo.json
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

async function openProtectionStatusPrChecks(page) {
  await page.getByRole('link', { name: 'Pull requests', exact: true }).first().click();
  await page.getByRole('link', { name: 'Protection status onboarding PR', exact: true }).first().click();
  await page.getByRole('link', { name: 'Checks', exact: true }).first().click();
  await expect(page.getByRole('combobox', { name: 'test', exact: true })).toBeVisible();
}

test('REQ-6-1-SCN-3 administrator sets the test check to success and it persists after reload', async ({ page }) => {
  await signInAsAdmin(page);
  await openBranchProtectionDemo(page);
  await openProtectionStatusPrChecks(page);

  const statusCombobox = page.getByRole('combobox', { name: 'test', exact: true });
  await expect(statusCombobox).toHaveValue('pending');

  await statusCombobox.click();
  await page.getByRole('option', { name: 'success', exact: true }).click();

  const saveButton = page.getByRole('button', { name: /^(Save|Update)$/ }).first();
  await expect(saveButton).toBeEnabled();
  await saveButton.click();

  await expect(page.getByRole('combobox', { name: 'test', exact: true })).toHaveValue('success');
  await expect(page.getByText(ADMIN_USER, { exact: true }).first()).toBeVisible();

  await page.reload();
  await page.getByRole('link', { name: 'Checks', exact: true }).first().click();

  await expect(page.getByRole('combobox', { name: 'test', exact: true })).toHaveValue('success');
  await expect(page.getByText(ADMIN_USER, { exact: true }).first()).toBeVisible();
});

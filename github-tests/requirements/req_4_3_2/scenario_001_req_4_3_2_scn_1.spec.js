// ARC_BENCH_SEED: branch-switch-demo-contributor-write.json
const { test, expect } = require('@playwright/test');

async function signInAsContributor(page) {
  await page.goto('/');
  await page.getByRole('link', { name: 'Sign in', exact: true }).click();
  await page.getByLabel('Username or email', { exact: true }).fill('branch-contributor');
  await page.getByLabel('Password', { exact: true }).fill('Valid-password-123!');
  await page.getByRole('button', { name: 'Sign in', exact: true }).click();
  await expect(page.getByText('branch-contributor', { exact: true })).toBeVisible();
}

async function openBranchSwitchDemoCodePage(page) {
  await page.goto('/');
  const searchBox = page.getByRole('searchbox', { name: 'Search', exact: true });
  await searchBox.fill('branch-switch-demo');
  await searchBox.press('Enter');
  await page.getByRole('link', { name: 'branch-switch-demo', exact: true }).first().click();
  await expect(page.getByRole('heading', { name: /branch-switch-demo/ }).first()).toBeVisible();
  await page.getByRole('link', { name: 'Code', exact: true }).first().click();
}

test('REQ-4-3-2-SCN-1 contributor creates a branch from main and keeps it selected after reload', async ({ page }) => {
  const branchName = `pw-branch-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;

  await signInAsContributor(page);
  await openBranchSwitchDemoCodePage(page);

  await page.getByRole('button', { name: 'Branch main', exact: true }).click();
  await page.getByLabel('Find branch', { exact: true }).fill(branchName);

  const createOption = page.getByRole('option', {
    name: `Create branch: ${branchName}`,
    exact: true,
  });
  await expect(createOption).toBeVisible();
  await createOption.click();

  await expect(page.getByRole('button', { name: `Branch ${branchName}`, exact: true })).toBeVisible();

  await page.reload();
  await expect(page.getByRole('button', { name: `Branch ${branchName}`, exact: true })).toBeVisible();
});

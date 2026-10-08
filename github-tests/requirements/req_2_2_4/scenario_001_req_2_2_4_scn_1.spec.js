// ARC_BENCH_SEED: org-owner-existing-member.json
const { test, expect } = require('@playwright/test');

test('REQ-2-2-4-SCN-1 owner removes a member from the organization and the removal persists after reload', async ({ page }) => {
  await page.goto('/');
  await expect(page.getByRole('link', { name: 'Sign in', exact: true })).toBeVisible();

  await page.getByRole('link', { name: 'Sign in', exact: true }).click();
  await page.getByLabel('Username or email', { exact: true }).fill('org-owner');
  await page.getByLabel('Password', { exact: true }).fill('Valid-password-123!');
  await page.getByRole('button', { name: 'Sign in', exact: true }).click();

  await expect(page.getByRole('button', { name: 'Account menu', exact: true })).toHaveCount(1);
  await page.getByRole('button', { name: 'Account menu', exact: true }).click();
  await page.getByRole('link', { name: 'Your organizations', exact: true }).click();
  await page.getByRole('link', { name: 'Acme Demo', exact: true }).first().click();
  await page.getByRole('link', { name: 'People', exact: true }).first().click();

  const existingMemberRow = page.getByText('existing-member', { exact: true });
  await expect(existingMemberRow).toBeVisible();

  await page.getByRole('button', { name: 'Member menu existing-member', exact: true }).click();
  await page.getByRole('menuitem', { name: 'Remove from organization', exact: true }).click();
  await page.getByRole('button', { name: 'Remove', exact: true }).click();

  await expect(existingMemberRow).toHaveCount(0);

  await page.reload();
  await expect(page.getByText('existing-member', { exact: true })).toHaveCount(0);
});

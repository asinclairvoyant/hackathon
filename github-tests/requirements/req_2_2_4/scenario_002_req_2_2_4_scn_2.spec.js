// ARC_BENCH_SEED: org-member-acme-demo-protected-member.json
const { test, expect } = require('@playwright/test');

test('REQ-2-2-4-SCN-2 a non-owner member sees the people list but no removal controls', async ({ page }) => {
  await page.goto('/');
  await expect(page.getByRole('link', { name: 'Sign in', exact: true })).toBeVisible();

  await page.getByRole('link', { name: 'Sign in', exact: true }).click();
  await page.getByLabel('Username or email', { exact: true }).fill('org-member');
  await page.getByLabel('Password', { exact: true }).fill('Valid-password-123!');
  await page.getByRole('button', { name: 'Sign in', exact: true }).click();

  await expect(page.getByRole('button', { name: 'Account menu', exact: true })).toHaveCount(1);
  await page.getByRole('button', { name: 'Account menu', exact: true }).click();
  await page.getByRole('link', { name: 'Your organizations', exact: true }).click();
  await page.getByRole('link', { name: 'Acme Demo', exact: true }).first().click();
  await page.getByRole('link', { name: 'People', exact: true }).first().click();

  await expect(page.getByText('protected-member', { exact: true })).toBeVisible();

  await expect(page.getByRole('button', { name: 'Member menu protected-member', exact: true })).toHaveCount(0);
  await expect(page.getByRole('menuitem', { name: 'Remove from organization', exact: true })).toHaveCount(0);
});

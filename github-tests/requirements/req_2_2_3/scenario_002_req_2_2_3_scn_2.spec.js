// ARC_BENCH_SEED: org-owner-existing-member.json
const { test, expect } = require('@playwright/test');

test('REQ-2-2-3-SCN-2 adding an existing member and an unknown account shows the exact errors without duplicating membership', async ({ page }) => {
  await page.goto('/');
  await page.getByRole('link', { name: 'Sign in', exact: true }).click();
  await page.getByLabel('Username or email', { exact: true }).fill('org-owner');
  await page.getByLabel('Password', { exact: true }).fill('Valid-password-123!');
  await page.getByRole('button', { name: 'Sign in', exact: true }).click();
  await expect(page.getByRole('button', { name: 'Account menu', exact: true })).toHaveCount(1);

  await page.getByRole('button', { name: 'Account menu', exact: true }).click();
  await page.getByRole('link', { name: 'Your organizations', exact: true }).click();
  await page.getByRole('link', { name: 'Acme Demo', exact: true }).first().click();
  await page.getByRole('link', { name: 'People', exact: true }).first().click();

  await page.getByText('Add member', { exact: true }).first().click();
  await expect(page.getByLabel('Username or email', { exact: true })).toBeVisible();

  await page.getByLabel('Username or email', { exact: true }).fill('existing-member');
  await page.getByRole('button', { name: 'Add member', exact: true }).last().click();
  await expect(page.getByText('Account is already a member', { exact: true })).toBeVisible();

  await page.getByLabel('Username or email', { exact: true }).fill('unknown-reviewer');
  await page.getByRole('button', { name: 'Add member', exact: true }).last().click();
  await expect(page.getByText('Account not found', { exact: true })).toBeVisible();

  await expect(page.getByText('existing-member', { exact: true })).toHaveCount(1);
});

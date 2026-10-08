// ARC_BENCH_SEED: org-owner-acme-demo-owner.json
const { test, expect } = require('@playwright/test');

async function openCreateTeamForm(page) {
  await page.goto('/');
  await page.getByRole('link', { name: 'Sign in', exact: true }).click();
  await page.getByLabel('Username or email', { exact: true }).fill('org-owner');
  await page.getByLabel('Password', { exact: true }).fill('Valid-password-123!');
  await page.getByRole('button', { name: 'Sign in', exact: true }).click();
  await expect(page.getByRole('button', { name: 'Account menu', exact: true })).toHaveCount(1);

  await page.getByRole('button', { name: 'Account menu', exact: true }).click();
  await page.getByRole('link', { name: 'Your organizations', exact: true }).click();
  await page.getByRole('link', { name: 'Acme Demo', exact: true }).first().click();
  await page.getByRole('link', { name: 'Teams', exact: true }).first().click();
  await page.getByRole('link', { name: 'New team', exact: true }).click();
  await expect(page.getByLabel('Team name', { exact: true })).toBeVisible();
}

test('REQ-2-2-1-SCN-2 a malformed team name displays the exact invalid-team message', async ({ page }) => {
  await openCreateTeamForm(page);

  await page.getByLabel('Team name', { exact: true }).fill('-invalid-team');
  await page.getByRole('button', { name: 'Create team', exact: true }).click();

  await expect(page.getByText('Team name is invalid', { exact: true })).toBeVisible();
});

// ARC_BENCH_SEED: org-owner-new-member-secret-research.json
const { test, expect } = require('@playwright/test');

async function openPeoplePage(page) {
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
}

test('REQ-2-2-3-SCN-1 directly adding a registered non-member saves the Member role, persists after reload, and leaves the ungranted private repository inaccessible', async ({ page, browser }) => {
  await openPeoplePage(page);

  await page.getByText('Add member', { exact: true }).first().click();
  await expect(page.getByLabel('Username or email', { exact: true })).toBeVisible();

  await page.getByLabel('Username or email', { exact: true }).fill('new-member');
  await page.getByLabel('Role', { exact: true }).click();
  await page.getByRole('option', { name: 'Member', exact: true }).click();
  await page.getByRole('button', { name: 'Add member', exact: true }).last().click();

  await expect(page.getByText('new-member', { exact: true })).toBeVisible();
  await expect(page.getByText('Member', { exact: true })).toBeVisible();
  await expect(page.getByText('Pending invitation')).toHaveCount(0);

  await page.reload();
  await expect(page.getByText('new-member', { exact: true })).toBeVisible();

  const context = await browser.newContext();
  const memberPage = await context.newPage();
  await memberPage.goto('/');
  await memberPage.getByRole('link', { name: 'Sign in', exact: true }).click();
  await memberPage.getByLabel('Username or email', { exact: true }).fill('new-member@example.test');
  await memberPage.getByLabel('Password', { exact: true }).fill('Valid-password-123!');
  await memberPage.getByRole('button', { name: 'Sign in', exact: true }).click();
  await expect(memberPage.getByRole('button', { name: 'Account menu', exact: true })).toHaveCount(1);

  await memberPage.getByRole('button', { name: 'Account menu', exact: true }).click();
  await memberPage.getByRole('link', { name: 'Your organizations', exact: true }).click();
  await expect(memberPage.getByRole('link', { name: 'Acme Demo', exact: true })).toBeVisible();

  await memberPage.goto('/organizations/acme-demo/repositories/secret-research');
  await expect(memberPage.getByText('Access denied', { exact: true })).toBeVisible();
  await context.close();
});

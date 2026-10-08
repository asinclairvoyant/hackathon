// ARC_BENCH_SEED: req-5-2-1-issue-author-acme-docs.json
const { test, expect } = require('@playwright/test');

test('REQ-5-2-1-SCN-2 whitespace-only title is rejected and creates no issue', async ({ page }) => {
  await page.goto('/');

  await page.getByRole('link', { name: 'Sign in', exact: true }).click();
  await page.getByLabel('Username or email', { exact: true }).fill('issue-author');
  await page.getByLabel('Password', { exact: true }).fill('Valid-password-123!');
  await page.getByRole('button', { name: 'Sign in', exact: true }).click();
  await expect(page.getByText('issue-author', { exact: true })).toBeVisible();

  await page.goto('/');
  const searchBox = page.getByRole('searchbox', { name: 'Search', exact: true });
  await searchBox.fill('acme-docs');
  await searchBox.press('Enter');
  await page.getByRole('link', { name: 'acme-docs', exact: true }).first().click();
  await page.getByRole('link', { name: 'Issues', exact: true }).click();

  const newIssueLink = page.getByRole('link', { name: 'New issue', exact: true });
  await expect(newIssueLink).toBeVisible();

  const issueLinksBefore = await page.getByRole('link').count();

  await newIssueLink.click();
  await page.getByLabel('Title', { exact: true }).fill('   ');
  await page.getByRole('button', { name: 'Submit new issue', exact: true }).click();

  await expect(page.getByText(/required/i).first()).toBeVisible();
  await expect(page.getByRole('button', { name: 'Submit new issue', exact: true })).toBeVisible();

  await page.goto('/');
  await page.getByRole('searchbox', { name: 'Search', exact: true }).fill('acme-docs');
  await page.getByRole('searchbox', { name: 'Search', exact: true }).press('Enter');
  await page.getByRole('link', { name: 'acme-docs', exact: true }).first().click();
  await page.getByRole('link', { name: 'Issues', exact: true }).click();

  await expect(page.getByRole('link', { name: 'Improve onboarding', exact: true })).toHaveCount(1);
  await expect(page.getByRole('link', { name: 'New issue', exact: true })).toBeVisible();
  await expect(page.getByRole('link')).toHaveCount(issueLinksBefore);
});

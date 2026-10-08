// ARC_BENCH_SEED: req-5-2-1-issue-author-acme-docs.json
const { test, expect } = require('@playwright/test');

const TITLE = 'Document API rate limits';
const DESCRIPTION = 'Explain how to read the rate limit headers.';

test('REQ-5-2-1-SCN-1 issue author creates a repository issue and sees it listed', async ({ page }) => {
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

  const issuesLink = page.getByRole('link', { name: 'Issues', exact: true });
  await expect(issuesLink).toBeVisible();
  await issuesLink.click();

  const newIssueLink = page.getByRole('link', { name: 'New issue', exact: true });
  await expect(newIssueLink).toBeVisible();
  await newIssueLink.click();

  await page.getByLabel('Title', { exact: true }).fill(TITLE);
  await page.getByLabel('Description', { exact: true }).fill(DESCRIPTION);
  await page.getByRole('button', { name: 'Submit new issue', exact: true }).click();

  await expect(page.getByRole('heading', { name: TITLE, exact: true })).toBeVisible();
  await expect(page.getByText(DESCRIPTION, { exact: true })).toBeVisible();
  await expect(page.getByText(/created this issue/).first()).toBeVisible();

  await page.goto('/');
  await page.getByRole('searchbox', { name: 'Search', exact: true }).fill('acme-docs');
  await page.getByRole('searchbox', { name: 'Search', exact: true }).press('Enter');
  await page.getByRole('link', { name: 'acme-docs', exact: true }).first().click();
  await page.getByRole('link', { name: 'Issues', exact: true }).click();

  await expect(page.getByRole('link', { name: TITLE, exact: true })).toBeVisible();
});

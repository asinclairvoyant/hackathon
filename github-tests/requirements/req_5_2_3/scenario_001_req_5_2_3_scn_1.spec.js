// ARC_BENCH_SEED: req-5-2-3-commenter-commentable-issue-acme-docs.json
const { test, expect } = require('@playwright/test');

const COMMENT_TEXT = 'The onboarding checklist should highlight the next step for new users.';

test('REQ-5-2-3-SCN-1 issue-commenter posts a comment and it persists after reload', async ({ page }) => {
  await page.goto('/');
  await page.getByRole('link', { name: 'Sign in', exact: true }).click();
  await page.getByLabel('Username or email', { exact: true }).fill('issue-commenter');
  await page.getByLabel('Password', { exact: true }).fill('Valid-password-123!');
  await page.getByRole('button', { name: 'Sign in', exact: true }).click();
  await expect(page.getByText('issue-commenter', { exact: true })).toBeVisible();

  await page.goto('/');
  const searchBox = page.getByRole('searchbox', { name: 'Search', exact: true });
  await searchBox.fill('acme-docs');
  await searchBox.press('Enter');
  await page.getByRole('link', { name: 'acme-docs', exact: true }).first().click();
  await page.getByRole('link', { name: 'Issues', exact: true }).first().click();
  await page.getByRole('link', { name: 'Commentable onboarding issue', exact: true }).first().click();

  await expect(
    page.getByRole('heading', { name: 'Commentable onboarding issue', exact: true }),
  ).toBeVisible();

  await page.getByLabel('Comment', { exact: true }).fill(COMMENT_TEXT);
  await page.getByRole('button', { name: 'Comment', exact: true }).click();

  const postedArticle = page.getByRole('article').filter({ hasText: COMMENT_TEXT });
  await expect(postedArticle).toHaveCount(1);
  await expect(postedArticle).toContainText(COMMENT_TEXT);
  await expect(postedArticle).toContainText('issue-commenter');
  await expect(page.getByText(/commented on this issue/).first()).toBeVisible();

  await page.reload();

  const reloadedArticle = page.getByRole('article').filter({ hasText: COMMENT_TEXT });
  await expect(reloadedArticle).toHaveCount(1);
  await expect(reloadedArticle).toContainText(COMMENT_TEXT);
  await expect(reloadedArticle).toContainText('issue-commenter');
});

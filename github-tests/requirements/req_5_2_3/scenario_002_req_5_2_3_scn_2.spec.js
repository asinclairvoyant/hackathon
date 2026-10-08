// ARC_BENCH_SEED: req-5-2-3-commenter-validation-issue-acme-docs.json
const { test, expect } = require('@playwright/test');

test('REQ-5-2-3-SCN-2 whitespace-only comment is rejected without adding a discussion article', async ({ page }) => {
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
  await page.getByRole('link', { name: 'Comment validation issue', exact: true }).first().click();

  await expect(
    page.getByRole('heading', { name: 'Comment validation issue', exact: true }),
  ).toBeVisible();

  const commentBox = page.getByLabel('Comment', { exact: true });
  const commentButton = page.getByRole('button', { name: 'Comment', exact: true });
  await expect(commentBox).toBeVisible();
  await expect(commentButton).toBeVisible();

  const articlesBefore = await page.getByRole('article').count();

  await commentBox.fill('   \n\t  ');

  // Attempt to submit only if the page keeps the button enabled.
  if (await commentButton.isEnabled()) {
    try {
      await commentButton.click({ timeout: 2000 });
    } catch (error) {
      // The button became disabled before the click; the poll below accepts
      // that as the rejection mechanism.
    }
  }

  // The requirement allows either live prevention (disabled button) or a
  // comment-required/empty validation message.
  const validationMessage = page.getByText(
    /comment.{0,80}(required|empty)|(required|empty).{0,80}comment/i,
  ).first();
  await expect
    .poll(
      async () => {
        if (await commentButton.isDisabled()) return true;
        return validationMessage.isVisible().catch(() => false);
      },
      { timeout: 5000 },
    )
    .toBe(true);

  await expect(page.getByRole('article')).toHaveCount(articlesBefore);

  await page.reload();
  await expect(page.getByRole('article')).toHaveCount(articlesBefore);
  await expect(
    page.getByText('Existing discussion comment before the validation attempt.', { exact: true }),
  ).toBeVisible();
});

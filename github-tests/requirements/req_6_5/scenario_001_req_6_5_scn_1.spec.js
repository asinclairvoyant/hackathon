// ARC_BENCH_SEED: req-6-5-mergeable-pr-acme-docs.json
const { test, expect } = require('@playwright/test');

const MAINTAINER_USER = 'pr-maintainer';
const PASSWORD = 'Valid-password-123!';
const PR_TITLE = 'Mergeable onboarding PR';

async function signInAsMaintainer(page) {
  await page.goto('/');
  await page.getByRole('link', { name: 'Sign in', exact: true }).click();
  await page.getByLabel('Username or email', { exact: true }).fill(MAINTAINER_USER);
  await page.getByLabel('Password', { exact: true }).fill(PASSWORD);
  await page.getByRole('button', { name: 'Sign in', exact: true }).click();
  await expect(page.getByText(MAINTAINER_USER, { exact: true })).toBeVisible();
}

async function openMergeablePullRequest(page) {
  await page.goto('/');
  const searchBox = page.getByRole('searchbox', { name: 'Search', exact: true });
  await searchBox.fill('acme-docs');
  await searchBox.press('Enter');
  await page.getByRole('link', { name: 'acme-docs', exact: true }).first().click();
  await expect(page.getByRole('heading', { name: /acme-docs/ }).first()).toBeVisible();

  await page.getByRole('link', { name: 'Pull requests', exact: true }).first().click();
  await page.getByRole('link', { name: PR_TITLE, exact: true }).click();
  await expect(page.getByRole('heading', { name: PR_TITLE, exact: true })).toBeVisible();
}

async function openMergedFileOnMain(page) {
  await page.goto('/');
  const searchBox = page.getByRole('searchbox', { name: 'Search', exact: true });
  await searchBox.fill('acme-docs');
  await searchBox.press('Enter');
  await page.getByRole('link', { name: 'acme-docs', exact: true }).first().click();
  await page.getByRole('link', { name: 'Code', exact: true }).first().click();
  await page.getByRole('link', { name: 'src', exact: true }).first().click();
  await page.getByRole('link', { name: 'search.ts', exact: true }).first().click();
}

test('REQ-6-5-SCN-1 maintainer merges the eligible PR with a merge commit and the merged state and result persist', async ({ page }) => {
  await signInAsMaintainer(page);
  await openMergeablePullRequest(page);

  await expect(page.getByText('Open', { exact: true }).first()).toBeVisible();

  const mergeButton = page.getByRole('button', { name: 'Merge pull request', exact: true });
  await expect(mergeButton).toBeVisible();
  await expect(mergeButton).toBeEnabled();

  const mergeMethod = page
    .getByRole('radio', { name: 'Create a merge commit', exact: true })
    .or(page.getByRole('combobox', { name: /Create a merge commit/ }))
    .or(page.getByRole('option', { name: 'Create a merge commit', exact: true }));
  await expect(mergeMethod.first()).toBeVisible();

  await mergeButton.click();
  await expect(page.getByRole('button', { name: 'Confirm merge', exact: true })).toBeVisible();
  await page.getByRole('button', { name: 'Confirm merge', exact: true }).click();

  await expect(
    page.getByText('Merged', { exact: true }).filter({ visible: true }).first(),
  ).toBeVisible();

  const mergeActivity = page.getByText(/merged/i).filter({ hasText: MAINTAINER_USER });
  await expect(mergeActivity.first()).toBeVisible();

  await expect(
    page.getByText(/commit\s+#?\d+|[0-9a-f]{7,40}/i).filter({ visible: true }).first(),
  ).toBeVisible();

  await expect(
    page
      .getByText(/\b20\d{2}\b|\b\d{1,2}:\d{2}\b|ago|just now|today|yesterday/i)
      .filter({ visible: true })
      .first(),
  ).toBeVisible();

  await page.reload();
  await expect(page.getByRole('heading', { name: PR_TITLE, exact: true })).toBeVisible();
  await expect(
    page.getByText('Merged', { exact: true }).filter({ visible: true }).first(),
  ).toBeVisible();

  await openMergedFileOnMain(page);
  await expect(page.getByText('search.ts', { exact: true }).first()).toBeVisible();
  await expect(page.getByText(/index\.query\(query\)/).first()).toBeVisible();
});

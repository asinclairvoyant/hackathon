// ARC_BENCH_SEED: req-6-2-2-compare-acme-docs.json
const { test, expect } = require('@playwright/test');

async function signInAsPrContributor(page) {
  await page.goto('/');
  await page.getByRole('link', { name: 'Sign in', exact: true }).click();
  await page.getByLabel('Username or email', { exact: true }).fill('pr-contributor@example.test');
  await page.getByLabel('Password', { exact: true }).fill('Valid-password-123!');
  await page.getByRole('button', { name: 'Sign in', exact: true }).click();
  await expect(page.getByText('pr-contributor', { exact: true }).first()).toBeVisible();
}

async function selectBranch(page, comboboxName, branchName) {
  await page.getByRole('combobox', { name: comboboxName, exact: true }).click();
  const option = page.getByRole('option', { name: branchName, exact: true });
  await expect(option).toBeVisible();
  await option.click();
}

async function openAcmeDocsPullRequests(page) {
  await page.goto('/');
  const searchBox = page.getByRole('searchbox', { name: 'Search', exact: true });
  await searchBox.fill('acme-docs');
  await searchBox.press('Enter');
  await page.getByRole('link', { name: 'acme-docs', exact: true }).first().click();
  await page.getByRole('link', { name: 'Pull requests', exact: true }).click();
}

test('REQ-6-2-3-SCN-2 whitespace-only pull request title shows a title-required message and creates no PR', async ({ page }) => {
  await signInAsPrContributor(page);
  await openAcmeDocsPullRequests(page);

  const prListLinksBefore = await page.getByRole('link').count();

  await page.getByRole('link', { name: 'New pull request', exact: true }).click();
  await selectBranch(page, 'Base', 'main');
  await selectBranch(page, 'Compare', 'feature-search');
  await page.getByRole('button', { name: 'Compare changes', exact: true }).click();
  await expect(page.getByText(/Implement search indexing/).first()).toBeVisible();

  const openForm = page
    .getByRole('link', { name: 'Create pull request', exact: true })
    .or(page.getByRole('button', { name: 'Create pull request', exact: true }));
  await expect(openForm).toBeVisible();
  await openForm.click();

  await page.getByLabel('Title', { exact: true }).fill('   ');
  await page
    .getByRole('button', { name: 'Create pull request', exact: true })
    .last()
    .click();

  await expect(page.getByText(/required/i).first()).toBeVisible();
  await expect(page.getByLabel('Title', { exact: true })).toBeVisible();

  await openAcmeDocsPullRequests(page);

  await expect(page.getByRole('link')).toHaveCount(prListLinksBefore);
  await expect(page.getByRole('link', { name: 'New pull request', exact: true })).toBeVisible();
});

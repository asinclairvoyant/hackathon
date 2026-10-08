// ARC_BENCH_SEED: file-management-demo-contributor-write.json
const { test, expect } = require('@playwright/test');

async function signInAsFileContributor(page) {
  await page.goto('/');
  await page.getByRole('link', { name: 'Sign in', exact: true }).click();
  await page.getByLabel('Username or email', { exact: true }).fill('file-contributor');
  await page.getByLabel('Password', { exact: true }).fill('Valid-password-123!');
  await page.getByRole('button', { name: 'Sign in', exact: true }).click();
  await expect(page.getByText('file-contributor', { exact: true })).toBeVisible();
}

async function openFileManagementDemoCodePage(page) {
  await page.goto('/');
  const searchBox = page.getByRole('searchbox', { name: 'Search', exact: true });
  await searchBox.fill('file-management-demo');
  await searchBox.press('Enter');
  await page.getByRole('link', { name: 'file-management-demo', exact: true }).first().click();
  await expect(page.getByRole('heading', { name: /file-management-demo/ }).first()).toBeVisible();
  await page.getByRole('link', { name: 'Code', exact: true }).first().click();
}

function addFileControl(page) {
  return page
    .getByRole('button', { name: 'Add file', exact: true })
    .or(page.getByRole('link', { name: 'Add file', exact: true }));
}

function createNewFileControl(page) {
  return page
    .getByRole('menuitem', { name: 'Create new file', exact: true })
    .or(page.getByRole('button', { name: 'Create new file', exact: true }))
    .or(page.getByRole('link', { name: 'Create new file', exact: true }));
}

test('REQ-4-4-SCN-1 contributor creates a new file and its commit appears in the file history', async ({ page }) => {
  const fileName = `pw-file-${Date.now()}-${Math.random().toString(36).slice(2, 8)}.md`;
  const fileContent = `Unique content for ${fileName}`;
  const commitMessage = `Add ${fileName}`;

  await signInAsFileContributor(page);
  await openFileManagementDemoCodePage(page);

  await addFileControl(page).click();
  await createNewFileControl(page).click();

  await page.getByLabel('File name', { exact: true }).fill(fileName);
  await page.getByLabel('File contents', { exact: true }).fill(fileContent);
  await page.getByLabel('Commit message', { exact: true }).fill(commitMessage);
  await page.getByRole('button', { name: 'Commit changes', exact: true }).click();

  await expect(page.getByText(fileName).first()).toBeVisible();
  await expect(page.getByText(fileContent).first()).toBeVisible();

  await page.getByRole('link', { name: 'Commits', exact: true }).first().click();
  await expect(page.getByText(commitMessage).first()).toBeVisible();
});

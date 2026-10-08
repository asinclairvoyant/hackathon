const { test, expect } = require('@playwright/test');

// ARC_BENCH_SEED: req_1_1_1_q3_sales.json

async function openQ3Sales(page) {
  await page.goto('/');
  const workbookLink = page.getByRole('link', { name: 'Q3 Sales', exact: true });
  await expect(workbookLink).toBeVisible();
  await workbookLink.click();
  await expect(page.getByText('Q3 Sales', { exact: true }).first()).toBeVisible();
}

async function expectSeededEditorState(page) {
  const sheet1Tab = page.getByRole('tab', { name: 'Sheet1', exact: true });
  await expect(sheet1Tab).toBeVisible();
  await expect(sheet1Tab).toHaveAttribute('aria-selected', 'true');
  const grid = page.getByRole('grid', { name: 'Worksheet grid', exact: true });
  await expect(grid).toBeVisible();
  const cellA1 = grid.getByRole('gridcell', { name: 'A1', exact: true });
  await expect(cellA1).toBeVisible();
  await expect(cellA1).toHaveText('Region');
}

test('the Rename workbook button opens a dialog prefilled with the last saved name', async ({ page }) => {
  await openQ3Sales(page);
  await page.getByRole('button', { name: 'Rename workbook', exact: true }).click();
  const nameInput = page.getByRole('textbox', { name: 'Workbook name', exact: true });
  await expect(nameInput).toBeVisible();
  await expect(nameInput).toHaveValue('Q3 Sales');
  await expect(page.getByRole('button', { name: 'Save', exact: true })).toBeVisible();
});

test('saving a new name updates the editor title and the home page link and persists after reopening', async ({ page }) => {
  await openQ3Sales(page);
  await page.getByRole('button', { name: 'Rename workbook', exact: true }).click();
  const nameInput = page.getByRole('textbox', { name: 'Workbook name', exact: true });
  await nameInput.fill('  Q3 Sales Report  ');
  await page.getByRole('button', { name: 'Save', exact: true }).click();
  await expect(page.getByText('Q3 Sales Report', { exact: true }).first()).toBeVisible();
  await expect(page.getByText('Q3 Sales', { exact: true })).toHaveCount(0);

  await page.goto('/');
  const renamedLink = page.getByRole('link', { name: 'Q3 Sales Report', exact: true });
  await expect(renamedLink).toBeVisible();
  await expect(page.getByRole('link', { name: 'Q3 Sales', exact: true })).toHaveCount(0);

  await renamedLink.click();
  await expect(page.getByText('Q3 Sales Report', { exact: true }).first()).toBeVisible();
  await expectSeededEditorState(page);

  await page.reload();
  await expect(page.getByText('Q3 Sales Report', { exact: true }).first()).toBeVisible();
  await expectSeededEditorState(page);
});

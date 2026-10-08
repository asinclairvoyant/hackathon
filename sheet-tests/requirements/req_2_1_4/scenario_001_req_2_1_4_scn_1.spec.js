const { test, expect } = require('@playwright/test');

// ARC_BENCH_SEED: req_2_1_3_q3_sales_sheets.json

const WORKBOOK_NAME = 'Q3 Sales';

function worksheetGrid(page) {
  return page.getByRole('grid', { name: 'Worksheet grid', exact: true });
}

function cell(grid, coordinate) {
  return grid.getByRole('gridcell', { name: coordinate, exact: true });
}

async function openQ3Sales(page) {
  await page.goto('/');
  const workbookLink = page.getByRole('link', { name: WORKBOOK_NAME, exact: true });
  await expect(workbookLink).toBeVisible();
  await workbookLink.click();
  const grid = worksheetGrid(page);
  await expect(grid).toBeVisible();
  return grid;
}

async function expectSheet1Rows(grid) {
  await expect(cell(grid, 'A2')).toHaveText('East');
  await expect(cell(grid, 'B2')).toHaveText('1200');
  await expect(cell(grid, 'A3')).toHaveText('North');
  await expect(cell(grid, 'B3')).toHaveText('800');
}

async function openDeleteDialog(page, worksheetName) {
  await page.getByRole('button', { name: `Worksheet options for ${worksheetName}`, exact: true }).click();
  await page.getByRole('menuitem', { name: 'Delete', exact: true }).click();
  const dialog = page.getByRole('dialog', { name: 'Delete worksheet', exact: true });
  await expect(dialog).toBeVisible();
  await expect(dialog).toContainText(worksheetName);
  return dialog;
}

test('deleting a worksheet from its tab menu removes the target tab and its data and activates an adjacent worksheet', async ({ page }) => {
  const grid = await openQ3Sales(page);
  await expect(page.getByRole('tab', { name: 'Sheet1', exact: true })).toHaveAttribute('aria-selected', 'true');
  await expect(page.getByRole('tab', { name: 'Sheet2', exact: true })).toBeVisible();
  await expectSheet1Rows(grid);

  const dialog = await openDeleteDialog(page, 'Sheet1');
  await dialog.getByRole('button', { name: 'Delete worksheet', exact: true }).click();

  await expect(page.getByRole('tab', { name: 'Sheet1', exact: true })).toHaveCount(0);
  await expect(page.getByRole('tab', { name: 'Sheet2', exact: true })).toHaveAttribute('aria-selected', 'true');
  const remainingGrid = worksheetGrid(page);
  await expect(cell(remainingGrid, 'A1')).toHaveText('');
  await expect(cell(remainingGrid, 'A2')).toHaveText('');
  await expect(cell(remainingGrid, 'B2')).toHaveText('');
  await expect(cell(remainingGrid, 'A3')).toHaveText('');
  await expect(cell(remainingGrid, 'B3')).toHaveText('');
});

test('the deleted worksheet tab stays absent after refresh and the remaining worksheet data persists', async ({ page }) => {
  const grid = await openQ3Sales(page);
  await expectSheet1Rows(grid);

  const dialog = await openDeleteDialog(page, 'Sheet2');
  await dialog.getByRole('button', { name: 'Delete worksheet', exact: true }).click();

  await expect(page.getByRole('tab', { name: 'Sheet2', exact: true })).toHaveCount(0);
  await expect(page.getByRole('tab', { name: 'Sheet1', exact: true })).toHaveAttribute('aria-selected', 'true');
  await expectSheet1Rows(worksheetGrid(page));

  await page.reload();
  await expect(page.getByRole('tab', { name: 'Sheet2', exact: true })).toHaveCount(0);
  await page.getByRole('tab', { name: 'Sheet1', exact: true }).click();
  await expectSheet1Rows(worksheetGrid(page));

  await page.goto('/');
  await page.getByRole('link', { name: WORKBOOK_NAME, exact: true }).click();
  await expect(page.getByRole('tab', { name: 'Sheet2', exact: true })).toHaveCount(0);
  await page.getByRole('tab', { name: 'Sheet1', exact: true }).click();
  await expectSheet1Rows(worksheetGrid(page));
});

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

test('clicking Delete when only one worksheet remains shows an error instead of opening the confirmation dialog', async ({ page }) => {
  const grid = await openQ3Sales(page);
  await expect(page.getByRole('tab', { name: 'Sheet1', exact: true })).toBeVisible();
  await expect(page.getByRole('tab', { name: 'Sheet2', exact: true })).toBeVisible();

  const dialog = await openDeleteDialog(page, 'Sheet2');
  await dialog.getByRole('button', { name: 'Delete worksheet', exact: true }).click();
  await expect(page.getByRole('tab', { name: 'Sheet2', exact: true })).toHaveCount(0);

  await page.getByRole('button', { name: 'Worksheet options for Sheet1', exact: true }).click();
  await page.getByRole('menuitem', { name: 'Delete', exact: true }).click();

  await expect(page.getByText('A workbook must contain at least one worksheet', { exact: true })).toBeVisible();
  await expect(page.getByRole('dialog', { name: 'Delete worksheet', exact: true })).toHaveCount(0);
  await expect(page.getByRole('tab', { name: 'Sheet1', exact: true })).toBeVisible();
  await expectSheet1Rows(worksheetGrid(page));
});

test('the rejected last-worksheet deletion leaves the workbook unchanged after refresh', async ({ page }) => {
  const grid = await openQ3Sales(page);
  const dialog = await openDeleteDialog(page, 'Sheet2');
  await dialog.getByRole('button', { name: 'Delete worksheet', exact: true }).click();
  await expect(page.getByRole('tab', { name: 'Sheet2', exact: true })).toHaveCount(0);

  await page.getByRole('button', { name: 'Worksheet options for Sheet1', exact: true }).click();
  await page.getByRole('menuitem', { name: 'Delete', exact: true }).click();
  await expect(page.getByText('A workbook must contain at least one worksheet', { exact: true })).toBeVisible();

  await page.reload();
  await expect(page.getByRole('tab', { name: 'Sheet1', exact: true })).toBeVisible();
  await expect(page.getByRole('tab', { name: 'Sheet2', exact: true })).toHaveCount(0);
  await expectSheet1Rows(worksheetGrid(page));
});

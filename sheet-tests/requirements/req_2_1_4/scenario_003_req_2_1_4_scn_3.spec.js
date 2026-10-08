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

async function dragSelect(page, grid, startCoord, endCoord) {
  const startCell = cell(grid, startCoord);
  const endCell = cell(grid, endCoord);
  await expect(startCell).toBeVisible();
  await expect(endCell).toBeVisible();
  const startBox = await startCell.boundingBox();
  const endBox = await endCell.boundingBox();
  expect(startBox).not.toBeNull();
  expect(endBox).not.toBeNull();
  await page.mouse.move(startBox.x + startBox.width / 2, startBox.y + startBox.height / 2);
  await page.mouse.down();
  await page.mouse.move(endBox.x + endBox.width / 2, endBox.y + endBox.height / 2, { steps: 8 });
  await page.mouse.up();
}

async function createRegionCountPivot(page, grid) {
  await dragSelect(page, grid, 'A1', 'A3');
  await page.getByRole('button', { name: 'Data', exact: true }).click();
  await page.getByRole('menuitem', { name: 'Create pivot table', exact: true }).click();

  const dialog = page.getByRole('dialog', { name: 'Create pivot table', exact: true });
  await expect(dialog).toBeVisible();
  await expect(dialog.getByText(/Source range: A1:A3/)).toBeVisible();
  await dialog.getByRole('radio', { name: 'New worksheet', exact: true }).check();
  await dialog.getByRole('button', { name: 'Create', exact: true }).click();

  await expect(page.getByRole('tab', { name: 'Pivot1', exact: true })).toBeVisible();
  const editor = page.getByRole('region', { name: 'Pivot table editor', exact: true });
  await expect(editor).toBeVisible();

  await editor.getByLabel('Rows', { exact: true }).click();
  await page.getByRole('option', { name: 'Region', exact: true }).click();
  await editor.getByLabel('Values', { exact: true }).click();
  await page.getByRole('option', { name: 'Region', exact: true }).click();
  await editor.getByLabel('Summarize by', { exact: true }).click();
  await page.getByRole('option', { name: 'COUNT', exact: true }).click();
  await editor.getByRole('button', { name: 'Apply', exact: true }).click();

  await page.getByRole('tab', { name: 'Pivot1', exact: true }).click();
  const pivotGrid = worksheetGrid(page);
  await expect(cell(pivotGrid, 'A1')).toHaveText('Region');
  await expect(cell(pivotGrid, 'B1')).toHaveText('COUNT of Region');
}

async function openDeleteDialog(page, worksheetName) {
  await page.getByRole('button', { name: `Worksheet options for ${worksheetName}`, exact: true }).click();
  await page.getByRole('menuitem', { name: 'Delete', exact: true }).click();
  const dialog = page.getByRole('dialog', { name: 'Delete worksheet', exact: true });
  await expect(dialog).toBeVisible();
  await expect(dialog).toContainText(worksheetName);
  return dialog;
}

test('deleting a worksheet that is still a pivot-table source is rejected with an error and the dialog closes', async ({ page }) => {
  const grid = await openQ3Sales(page);
  await createRegionCountPivot(page, grid);

  await page.getByRole('tab', { name: 'Sheet1', exact: true }).click();
  const dialog = await openDeleteDialog(page, 'Sheet1');
  await dialog.getByRole('button', { name: 'Delete worksheet', exact: true }).click();

  await expect(page.getByText('Please delete or rebuild dependent pivot tables first', { exact: true })).toBeVisible();
  await expect(page.getByRole('dialog', { name: 'Delete worksheet', exact: true })).toHaveCount(0);
  await expect(page.getByRole('tab', { name: 'Sheet1', exact: true })).toBeVisible();
  await expect(page.getByRole('tab', { name: 'Pivot1', exact: true })).toBeVisible();
});

test('after the rejected deletion both the source data and the pivot results remain unchanged and persist after refresh', async ({ page }) => {
  const grid = await openQ3Sales(page);
  await createRegionCountPivot(page, grid);

  const pivotGrid = worksheetGrid(page);
  const pivotResults = {};
  for (const coordinate of ['A1', 'B1', 'A2', 'B2']) {
    pivotResults[coordinate] = await cell(pivotGrid, coordinate).textContent();
  }

  await page.getByRole('tab', { name: 'Sheet1', exact: true }).click();
  const dialog = await openDeleteDialog(page, 'Sheet1');
  await dialog.getByRole('button', { name: 'Delete worksheet', exact: true }).click();

  await expect(page.getByText('Please delete or rebuild dependent pivot tables first', { exact: true })).toBeVisible();
  await expect(cell(worksheetGrid(page), 'A2')).toHaveText('East');
  await expect(cell(worksheetGrid(page), 'B2')).toHaveText('1200');
  await expect(cell(worksheetGrid(page), 'A3')).toHaveText('North');
  await expect(cell(worksheetGrid(page), 'B3')).toHaveText('800');

  await page.getByRole('tab', { name: 'Pivot1', exact: true }).click();
  for (const coordinate of ['A1', 'B1', 'A2', 'B2']) {
    await expect(cell(worksheetGrid(page), coordinate)).toHaveText(pivotResults[coordinate]);
  }

  await page.reload();
  await expect(page.getByRole('tab', { name: 'Sheet1', exact: true })).toBeVisible();
  await expect(page.getByRole('tab', { name: 'Pivot1', exact: true })).toBeVisible();
  await page.getByRole('tab', { name: 'Sheet1', exact: true }).click();
  await expect(cell(worksheetGrid(page), 'A2')).toHaveText('East');
  await expect(cell(worksheetGrid(page), 'B2')).toHaveText('1200');
  await expect(cell(worksheetGrid(page), 'A3')).toHaveText('North');
  await expect(cell(worksheetGrid(page), 'B3')).toHaveText('800');
});

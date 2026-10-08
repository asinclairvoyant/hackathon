const { test, expect } = require('@playwright/test');

// ARC_BENCH_SEED: req_2_1_3_q3_sales_sheets.json

const WORKBOOK_NAME = 'Q3 Sales';

function worksheetGrid(page) {
  return page.getByRole('grid', { name: 'Worksheet grid', exact: true });
}

function cell(grid, coordinate) {
  return grid.getByRole('gridcell', { name: coordinate, exact: true });
}

function formulaBar(page) {
  return page.getByLabel('Formula bar', { exact: true });
}

async function openQ3Sales(page) {
  await page.goto('/');
  await page.getByRole('link', { name: WORKBOOK_NAME, exact: true }).click();
  const grid = worksheetGrid(page);
  await expect(grid).toBeVisible();
  return grid;
}

test('the selected cell and formula bar switch to the target worksheet; a worksheet opened for the first time selects A1', async ({ page }) => {
  const sheet1Grid = await openQ3Sales(page);
  await expect(cell(sheet1Grid, 'A1')).toHaveAttribute('aria-selected', 'true');
  await expect(formulaBar(page)).toHaveValue('Region');
  await cell(sheet1Grid, 'A2').click();
  await expect(cell(sheet1Grid, 'A2')).toHaveAttribute('aria-selected', 'true');
  await expect(cell(sheet1Grid, 'A1')).toHaveAttribute('aria-selected', 'false');
  await expect(formulaBar(page)).toHaveValue('East');
  await cell(sheet1Grid, 'B2').click();
  await expect(formulaBar(page)).toHaveValue('1200');
  await page.getByRole('tab', { name: 'Sheet2', exact: true }).click();
  const sheet2Grid = worksheetGrid(page);
  await expect(cell(sheet2Grid, 'A1')).toHaveAttribute('aria-selected', 'true');
  await expect(cell(sheet2Grid, 'A2')).toHaveAttribute('aria-selected', 'false');
  await expect(formulaBar(page)).toHaveValue('');
  await page.getByRole('tab', { name: 'Sheet1', exact: true }).click();
  const backGrid = worksheetGrid(page);
  await expect(cell(backGrid, 'B2')).toHaveAttribute('aria-selected', 'true');
  await expect(cell(backGrid, 'A1')).toHaveAttribute('aria-selected', 'false');
  await expect(formulaBar(page)).toHaveValue('1200');
});

test('the confirmed selected cell and formula bar content of each worksheet persist after refresh', async ({ page }) => {
  const grid = await openQ3Sales(page);
  await cell(grid, 'B2').click();
  await expect(formulaBar(page)).toHaveValue('1200');
  await page.getByRole('tab', { name: 'Sheet2', exact: true }).click();
  await expect(cell(worksheetGrid(page), 'A1')).toHaveAttribute('aria-selected', 'true');
  await expect(formulaBar(page)).toHaveValue('');
  await page.getByRole('tab', { name: 'Sheet1', exact: true }).click();
  await page.reload();
  const reloadedGrid = worksheetGrid(page);
  await expect(reloadedGrid).toBeVisible();
  await expect(cell(reloadedGrid, 'B2')).toHaveAttribute('aria-selected', 'true');
  await expect(formulaBar(page)).toHaveValue('1200');
  await page.getByRole('tab', { name: 'Sheet2', exact: true }).click();
  await expect(cell(worksheetGrid(page), 'A1')).toHaveAttribute('aria-selected', 'true');
  await expect(formulaBar(page)).toHaveValue('');
});

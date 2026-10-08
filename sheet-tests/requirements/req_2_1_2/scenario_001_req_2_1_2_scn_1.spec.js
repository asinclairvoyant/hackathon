const { test, expect } = require('@playwright/test');

// ARC_BENCH_SEED: req_2_1_3_q3_sales_sheets.json

const WORKBOOK_NAME = 'Q3 Sales';

const SHEET1_CELLS = {
  A1: 'Region',
  A2: 'East',
  B2: '1200',
  A3: 'North',
  B3: '800',
};

const SHEET2_EMPTY_COORDS = ['A1', 'A2', 'B2', 'A3', 'B3'];

function worksheetGrid(page) {
  return page.getByRole('grid', { name: 'Worksheet grid', exact: true });
}

function cell(grid, coordinate) {
  return grid.getByRole('gridcell', { name: coordinate, exact: true });
}

async function openQ3Sales(page) {
  await page.goto('/');
  await page.getByRole('link', { name: WORKBOOK_NAME, exact: true }).click();
  const grid = worksheetGrid(page);
  await expect(grid).toBeVisible();
  return grid;
}

async function expectSheet1Grid(grid) {
  for (const [coordinate, text] of Object.entries(SHEET1_CELLS)) {
    await expect(cell(grid, coordinate)).toHaveText(text);
  }
}

async function expectSheet2Blank(grid) {
  for (const coordinate of SHEET2_EMPTY_COORDS) {
    await expect(cell(grid, coordinate)).toHaveText('');
  }
}

test('clicking another ARIA tab switches the grid to the target worksheet and back without modifying the source rows', async ({ page }) => {
  const sheet1Grid = await openQ3Sales(page);
  await expect(sheet1Grid).toHaveAttribute('aria-multiselectable', 'true');
  await expectSheet1Grid(sheet1Grid);
  await expect(page.getByRole('tab', { name: 'Sheet2', exact: true })).toBeVisible();
  await page.getByRole('tab', { name: 'Sheet2', exact: true }).click();
  const sheet2Grid = worksheetGrid(page);
  await expect(sheet2Grid).toBeVisible();
  await expect(sheet2Grid).toHaveAttribute('aria-multiselectable', 'true');
  await expectSheet2Blank(sheet2Grid);
  await expect(page.getByRole('tab', { name: 'Sheet2', exact: true })).toHaveAttribute('aria-selected', 'true');
  await expect(page.getByRole('tab', { name: 'Sheet1', exact: true })).toHaveAttribute('aria-selected', 'false');
  await page.getByRole('tab', { name: 'Sheet1', exact: true }).click();
  await expect(page.getByRole('tab', { name: 'Sheet1', exact: true })).toHaveAttribute('aria-selected', 'true');
  await expectSheet1Grid(worksheetGrid(page));
});

test('the worksheet switch and the source rows remain persisted after refreshing the editor page', async ({ page }) => {
  const sheet1Grid = await openQ3Sales(page);
  await expectSheet1Grid(sheet1Grid);
  await page.getByRole('tab', { name: 'Sheet2', exact: true }).click();
  await expectSheet2Blank(worksheetGrid(page));
  await page.getByRole('tab', { name: 'Sheet1', exact: true }).click();
  await expectSheet1Grid(worksheetGrid(page));
  await page.reload();
  const reloadedGrid = worksheetGrid(page);
  await expect(reloadedGrid).toBeVisible();
  await expect(page.getByRole('tab', { name: 'Sheet1', exact: true })).toHaveAttribute('aria-selected', 'true');
  await expectSheet1Grid(reloadedGrid);
  await page.getByRole('tab', { name: 'Sheet2', exact: true }).click();
  await expectSheet2Blank(worksheetGrid(page));
  await page.getByRole('tab', { name: 'Sheet1', exact: true }).click();
  await expectSheet1Grid(worksheetGrid(page));
});

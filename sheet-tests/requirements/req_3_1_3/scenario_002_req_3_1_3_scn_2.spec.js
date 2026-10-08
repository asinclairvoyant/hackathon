const { test, expect } = require('@playwright/test');

// ARC_BENCH_SEED: req_3_1_3_q3_sales_selection.json

const WORKBOOK_NAME = 'Q3 Sales';

const SEEDED_CELLS = {
  A1: 'Item',
  B1: 'Qty',
  A2: 'Pen',
  B2: '4',
};

const TARGET_COORDS = ['D1', 'E1', 'D2', 'E2'];

function worksheetGrid(page) {
  return page.getByRole('grid', { name: 'Worksheet grid', exact: true });
}

function cell(grid, coord) {
  return grid.getByRole('gridcell', { name: coord, exact: true });
}

async function expectCellSelected(grid, coord, selected) {
  await expect(cell(grid, coord)).toHaveAttribute('aria-selected', String(selected));
}

async function openWorkbook(page) {
  await page.goto('/');
  await page.getByRole('link', { name: WORKBOOK_NAME, exact: true }).click();
  const grid = worksheetGrid(page);
  await expect(grid).toBeVisible();
  return grid;
}

async function expectSeededState(grid) {
  for (const [coord, value] of Object.entries(SEEDED_CELLS)) {
    await expect(cell(grid, coord)).toHaveText(value);
  }
  for (const coord of TARGET_COORDS) {
    await expect(cell(grid, coord)).toHaveText('');
  }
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

test('switching to another worksheet and back preserves the original worksheet complete rectangle selection', async ({ page }) => {
  const grid = await openWorkbook(page);
  await expect(grid).toHaveAttribute('aria-multiselectable', 'true');
  await expectSeededState(grid);
  await dragSelect(page, grid, 'D1', 'E2');
  for (const coord of TARGET_COORDS) {
    await expectCellSelected(grid, coord, true);
  }
  await page.getByRole('tab', { name: 'Sheet2', exact: true }).click();
  const sheet2Grid = worksheetGrid(page);
  await expect(sheet2Grid).toBeVisible();
  for (const coord of TARGET_COORDS) {
    await expectCellSelected(sheet2Grid, coord, false);
  }
  await page.getByRole('tab', { name: 'Sheet1', exact: true }).click();
  const sheet1Grid = worksheetGrid(page);
  await expect(sheet1Grid).toBeVisible();
  for (const coord of TARGET_COORDS) {
    await expectCellSelected(sheet1Grid, coord, true);
  }
  for (const coord of ['A1', 'B1', 'A2', 'B2']) {
    await expectCellSelected(sheet1Grid, coord, false);
  }
});

test('reopening the workbook from the home page restores the saved complete rectangle on the active worksheet', async ({ page }) => {
  const grid = await openWorkbook(page);
  await dragSelect(page, grid, 'D1', 'E2');
  for (const coord of TARGET_COORDS) {
    await expectCellSelected(grid, coord, true);
  }
  await page.goto('/');
  await page.getByRole('link', { name: WORKBOOK_NAME, exact: true }).click();
  const reopenedGrid = worksheetGrid(page);
  await expect(reopenedGrid).toBeVisible();
  for (const coord of TARGET_COORDS) {
    await expectCellSelected(reopenedGrid, coord, true);
  }
  for (const coord of ['A1', 'B1', 'A2', 'B2', 'C1', 'C2', 'D3', 'E3']) {
    await expectCellSelected(reopenedGrid, coord, false);
  }
});

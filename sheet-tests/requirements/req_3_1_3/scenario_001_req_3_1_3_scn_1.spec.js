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

test('clicking a single cell in the seeded range selects only that cell without expanding to adjacent data', async ({ page }) => {
  const grid = await openWorkbook(page);
  await expect(grid).toHaveAttribute('aria-multiselectable', 'true');
  await expectSeededState(grid);
  await cell(grid, 'A1').click();
  await expectCellSelected(grid, 'A1', true);
  await expectCellSelected(grid, 'B1', false);
  await expectCellSelected(grid, 'A2', false);
  await expectCellSelected(grid, 'B2', false);
});

test('dragging from A1 to B2 selects exactly the contiguous A1:B2 rectangle and nothing outside it', async ({ page }) => {
  const grid = await openWorkbook(page);
  await expect(grid).toHaveAttribute('aria-multiselectable', 'true');
  await dragSelect(page, grid, 'A1', 'B2');
  for (const coord of ['A1', 'B1', 'A2', 'B2']) {
    await expectCellSelected(grid, coord, true);
  }
  for (const coord of ['C1', 'C2', 'A3', 'B3', 'D1', 'E1', 'D2', 'E2']) {
    await expectCellSelected(grid, coord, false);
  }
});

test('dragging a sub-rectangle inside the seeded data does not implicitly expand to adjacent existing cells', async ({ page }) => {
  const grid = await openWorkbook(page);
  await dragSelect(page, grid, 'A1', 'A2');
  for (const coord of ['A1', 'A2']) {
    await expectCellSelected(grid, coord, true);
  }
  for (const coord of ['B1', 'B2', 'C1', 'A3']) {
    await expectCellSelected(grid, coord, false);
  }
});

test('selecting another cell or rectangle replaces the previous selection and updates the ARIA state', async ({ page }) => {
  const grid = await openWorkbook(page);
  await dragSelect(page, grid, 'A1', 'B2');
  await cell(grid, 'D1').click();
  await expectCellSelected(grid, 'D1', true);
  for (const coord of ['A1', 'B1', 'A2', 'B2', 'E1', 'D2', 'E2']) {
    await expectCellSelected(grid, coord, false);
  }
  await dragSelect(page, grid, 'D1', 'E2');
  for (const coord of TARGET_COORDS) {
    await expectCellSelected(grid, coord, true);
  }
  for (const coord of ['A1', 'B1', 'A2', 'B2', 'C1', 'C2', 'D3', 'E3']) {
    await expectCellSelected(grid, coord, false);
  }
});

test('the complete selected rectangle, not just its top-left corner, persists after refreshing the page', async ({ page }) => {
  const grid = await openWorkbook(page);
  await dragSelect(page, grid, 'D1', 'E2');
  for (const coord of TARGET_COORDS) {
    await expectCellSelected(grid, coord, true);
  }
  await page.reload();
  const reloadedGrid = worksheetGrid(page);
  await expect(reloadedGrid).toBeVisible();
  for (const coord of TARGET_COORDS) {
    await expectCellSelected(reloadedGrid, coord, true);
  }
  for (const coord of ['A1', 'B1', 'A2', 'B2', 'C1', 'C2', 'D3', 'E3']) {
    await expectCellSelected(reloadedGrid, coord, false);
  }
});

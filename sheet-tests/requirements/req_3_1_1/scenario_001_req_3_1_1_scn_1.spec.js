const { test, expect } = require('@playwright/test');

// ARC_BENCH_SEED: req_3_1_1_q3_sales_edit.json

const WORKBOOK_NAME = 'Q3 Sales';

const SEEDED_CELLS = {
  A1: 'Item',
  B1: 'Qty',
  A2: 'Pen',
  B2: '4',
};

const TARGET_VALUES = {
  D1: 'East',
  E1: '1200',
  D2: 'North',
  E2: '800',
};

function formulaBar(page) {
  return page.getByLabel('Formula bar', { exact: true });
}

async function openWorkbook(page) {
  await page.goto('/');
  await page.getByRole('link', { name: WORKBOOK_NAME, exact: true }).click();
  const grid = page.getByRole('grid', { name: 'Worksheet grid', exact: true });
  await expect(grid).toBeVisible();
  return grid;
}

async function expectGridCells(grid, values) {
  for (const [coord, text] of Object.entries(values)) {
    await expect(grid.getByRole('gridcell', { name: coord, exact: true })).toHaveText(text);
  }
}

async function editCellThroughGrid(page, grid, coord, value) {
  await grid.getByRole('gridcell', { name: coord, exact: true }).dblclick();
  const editor = page.getByRole('textbox', { name: `Edit ${coord}`, exact: true });
  await expect(editor).toBeVisible();
  await editor.fill(value);
  await editor.press('Enter');
  await expect(grid.getByRole('gridcell', { name: coord, exact: true })).toHaveText(value);
}

test('entering East, 1200, North, and 800 through the grid editor commits them into D1:E2 while the seeded A1:B2 range stays unchanged', async ({ page }) => {
  const grid = await openWorkbook(page);
  for (const [coord, value] of Object.entries(TARGET_VALUES)) {
    await editCellThroughGrid(page, grid, coord, value);
  }
  await expectGridCells(grid, TARGET_VALUES);
  await expectGridCells(grid, SEEDED_CELLS);
  await grid.getByRole('gridcell', { name: 'D1', exact: true }).click();
  await expect(formulaBar(page)).toHaveValue('East');
});

test('the grid-entered values, the seeded A1:B2 range, and the formula bar content persist after refresh', async ({ page }) => {
  const grid = await openWorkbook(page);
  for (const [coord, value] of Object.entries(TARGET_VALUES)) {
    await editCellThroughGrid(page, grid, coord, value);
  }
  await page.reload();
  const reloadedGrid = page.getByRole('grid', { name: 'Worksheet grid', exact: true });
  await expect(reloadedGrid).toBeVisible();
  await expectGridCells(reloadedGrid, TARGET_VALUES);
  await expectGridCells(reloadedGrid, SEEDED_CELLS);
  await reloadedGrid.getByRole('gridcell', { name: 'D1', exact: true }).click();
  await expect(formulaBar(page)).toHaveValue('East');
});

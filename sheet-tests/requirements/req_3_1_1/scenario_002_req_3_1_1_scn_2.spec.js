const { test, expect } = require('@playwright/test');

// ARC_BENCH_SEED: req_3_1_1_q3_sales_edit.json

const WORKBOOK_NAME = 'Q3 Sales';

const SEEDED_CELLS = {
  A1: 'Item',
  B1: 'Qty',
  A2: 'Pen',
  B2: '4',
};

const TARGET_COORDS = ['D1', 'E1', 'D2', 'E2'];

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

async function expectTargetRangeEmpty(grid) {
  for (const coord of TARGET_COORDS) {
    await expect(grid.getByRole('gridcell', { name: coord, exact: true })).toHaveText('');
  }
}

async function cancelEntryInCell(page, grid, coord, value) {
  await grid.getByRole('gridcell', { name: coord, exact: true }).dblclick();
  const editor = page.getByRole('textbox', { name: `Edit ${coord}`, exact: true });
  await expect(editor).toBeVisible();
  await editor.fill(value);
  await editor.press('Escape');
  await expect(page.getByRole('textbox', { name: `Edit ${coord}`, exact: true })).toHaveCount(0);
  await expect(grid.getByRole('gridcell', { name: coord, exact: true })).toHaveText('');
  await grid.getByRole('gridcell', { name: coord, exact: true }).click();
  await expect(formulaBar(page)).toHaveValue('');
}

test('pressing Escape cancels each uncommitted entry so the target range and seeded A1:B2 range stay unchanged', async ({ page }) => {
  const grid = await openWorkbook(page);
  for (const coord of TARGET_COORDS) {
    await cancelEntryInCell(page, grid, coord, TARGET_VALUES[coord]);
  }
  await expectTargetRangeEmpty(grid);
  await expectGridCells(grid, SEEDED_CELLS);
});

test('after pressing Escape and refreshing, the original seeded state remains unchanged', async ({ page }) => {
  const grid = await openWorkbook(page);
  for (const coord of TARGET_COORDS) {
    await cancelEntryInCell(page, grid, coord, TARGET_VALUES[coord]);
  }
  await page.reload();
  const reloadedGrid = page.getByRole('grid', { name: 'Worksheet grid', exact: true });
  await expect(reloadedGrid).toBeVisible();
  await expectTargetRangeEmpty(reloadedGrid);
  await expectGridCells(reloadedGrid, SEEDED_CELLS);
});

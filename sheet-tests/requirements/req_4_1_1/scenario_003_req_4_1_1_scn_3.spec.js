const { test, expect } = require('@playwright/test');

// ARC_BENCH_SEED: req_4_1_1_q3_sales_basic_formulas.json

const WORKBOOK_NAME = 'Q3 Sales';

const SEEDED_CELLS = {
  A1: '2',
  B1: '3',
  C1: '5',
  C2: '10',
};

const WORKFLOW_VALUES = {
  A2: 'East',
  B2: '1200',
  A3: 'North',
  B3: '800',
};

const SOURCE_VALUES = {
  A5: '4',
  A6: '6',
  A8: '8',
};

const FORMULAS = {
  C5: { formula: '=SUM(A5:A9)', result: '18' },
  C6: { formula: '=AVERAGE(A5:A9)', result: '6' },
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

async function expectGridCell(grid, coord, text) {
  await expect(grid.getByRole('gridcell', { name: coord, exact: true })).toHaveText(text);
}

async function expectGridCells(grid, values) {
  for (const [coord, text] of Object.entries(values)) {
    await expectGridCell(grid, coord, text);
  }
}

async function enterCellThroughGrid(page, grid, coord, value) {
  await grid.getByRole('gridcell', { name: coord, exact: true }).dblclick();
  const editor = page.getByRole('textbox', { name: `Edit ${coord}`, exact: true });
  await expect(editor).toBeVisible();
  await editor.fill(value);
  await editor.press('Enter');
}

async function enterFormulaThroughBar(page, grid, coord, formula) {
  await grid.getByRole('gridcell', { name: coord, exact: true }).click();
  await formulaBar(page).fill(formula);
  await formulaBar(page).press('Enter');
}

test('SUM and AVERAGE over a contiguous range with blank cells use only the numeric cells', async ({ page }) => {
  const grid = await openWorkbook(page);
  for (const [coord, value] of Object.entries(SOURCE_VALUES)) {
    await enterCellThroughGrid(page, grid, coord, value);
  }
  for (const [coord, entry] of Object.entries(FORMULAS)) {
    await enterFormulaThroughBar(page, grid, coord, entry.formula);
  }
  for (const [coord, entry] of Object.entries(FORMULAS)) {
    await expectGridCell(grid, coord, entry.result);
    await grid.getByRole('gridcell', { name: coord, exact: true }).click();
    await expect(formulaBar(page)).toHaveValue(entry.formula);
  }
});

test('SUM and AVERAGE recalculate from the current source data and persist after refresh with the entered workflow values', async ({ page }) => {
  const grid = await openWorkbook(page);
  for (const [coord, value] of Object.entries(SOURCE_VALUES)) {
    await enterCellThroughGrid(page, grid, coord, value);
  }
  for (const [coord, entry] of Object.entries(FORMULAS)) {
    await enterFormulaThroughBar(page, grid, coord, entry.formula);
  }
  await enterCellThroughGrid(page, grid, 'A5', '7');
  await expectGridCell(grid, 'C5', '21');
  await expectGridCell(grid, 'C6', '7');
  for (const [coord, value] of Object.entries(WORKFLOW_VALUES)) {
    await enterCellThroughGrid(page, grid, coord, value);
  }
  await page.reload();
  const reloadedGrid = page.getByRole('grid', { name: 'Worksheet grid', exact: true });
  await expect(reloadedGrid).toBeVisible();
  await expectGridCells(reloadedGrid, WORKFLOW_VALUES);
  await expectGridCells(reloadedGrid, SEEDED_CELLS);
  await expectGridCells(reloadedGrid, { A5: '7', A6: '6', A8: '8' });
  await expectGridCell(reloadedGrid, 'C5', '21');
  await expectGridCell(reloadedGrid, 'C6', '7');
  await reloadedGrid.getByRole('gridcell', { name: 'C5', exact: true }).click();
  await expect(formulaBar(page)).toHaveValue('=SUM(A5:A9)');
  await reloadedGrid.getByRole('gridcell', { name: 'C6', exact: true }).click();
  await expect(formulaBar(page)).toHaveValue('=AVERAGE(A5:A9)');
});

const { test, expect } = require('@playwright/test');

// ARC_BENCH_SEED: req_4_1_1_q3_sales_basic_formulas.json

const WORKBOOK_NAME = 'Q3 Sales';

const SEEDED_CELLS = {
  A1: '2',
  B1: '3',
  C1: '5',
  C2: '10',
};

const SEEDED_FORMULAS = {
  C1: '=A1+B1',
  C2: '=C1*2',
};

const WORKFLOW_VALUES = {
  A2: 'East',
  B2: '1200',
  A3: 'North',
  B3: '800',
};

const ERROR_CELL = 'D1';
const ERROR_FORMULA = '=D1+1';
const ERROR_VALUE = '#REF!';
const DEPENDENT_CELL = 'D2';
const DEPENDENT_FORMULA = '=D1*2';
const DEPENDENT_RESULT = '10';
const FIX_FORMULA = '=A1+B1';
const FIX_RESULT = '5';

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

async function expectSeededState(page, grid) {
  await expectGridCells(grid, SEEDED_CELLS);
  for (const [coord, formula] of Object.entries(SEEDED_FORMULAS)) {
    await grid.getByRole('gridcell', { name: coord, exact: true }).click();
    await expect(formulaBar(page)).toHaveValue(formula);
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

test('a circular reference formula displays #REF! in the grid and its original formula in the formula bar, without blocking other cells', async ({ page }) => {
  const grid = await openWorkbook(page);
  await expectSeededState(page, grid);
  for (const [coord, value] of Object.entries(WORKFLOW_VALUES)) {
    await enterCellThroughGrid(page, grid, coord, value);
  }
  await enterFormulaThroughBar(page, grid, ERROR_CELL, ERROR_FORMULA);
  await expectGridCell(grid, ERROR_CELL, ERROR_VALUE);
  await grid.getByRole('gridcell', { name: ERROR_CELL, exact: true }).click();
  await expect(formulaBar(page)).toHaveValue(ERROR_FORMULA);
  await expectGridCells(grid, WORKFLOW_VALUES);
  await expectGridCells(grid, SEEDED_CELLS);
});

test('the #REF! circular reference error and its original formula persist after refresh, and fixing the formula updates the grid, formula bar, and dependents', async ({ page }) => {
  const grid = await openWorkbook(page);
  for (const [coord, value] of Object.entries(WORKFLOW_VALUES)) {
    await enterCellThroughGrid(page, grid, coord, value);
  }
  await enterFormulaThroughBar(page, grid, ERROR_CELL, ERROR_FORMULA);
  await expectGridCell(grid, ERROR_CELL, ERROR_VALUE);

  await page.reload();
  const reloadedGrid = page.getByRole('grid', { name: 'Worksheet grid', exact: true });
  await expect(reloadedGrid).toBeVisible();
  await expectGridCell(reloadedGrid, ERROR_CELL, ERROR_VALUE);
  await reloadedGrid.getByRole('gridcell', { name: ERROR_CELL, exact: true }).click();
  await expect(formulaBar(page)).toHaveValue(ERROR_FORMULA);
  await expectGridCells(reloadedGrid, WORKFLOW_VALUES);
  await expectGridCells(reloadedGrid, SEEDED_CELLS);

  await enterFormulaThroughBar(page, reloadedGrid, DEPENDENT_CELL, DEPENDENT_FORMULA);
  await enterFormulaThroughBar(page, reloadedGrid, ERROR_CELL, FIX_FORMULA);
  await expectGridCell(reloadedGrid, ERROR_CELL, FIX_RESULT);
  await reloadedGrid.getByRole('gridcell', { name: ERROR_CELL, exact: true }).click();
  await expect(formulaBar(page)).toHaveValue(FIX_FORMULA);
  await expectGridCell(reloadedGrid, DEPENDENT_CELL, DEPENDENT_RESULT);

  await page.reload();
  const finalGrid = page.getByRole('grid', { name: 'Worksheet grid', exact: true });
  await expect(finalGrid).toBeVisible();
  await expectGridCell(finalGrid, ERROR_CELL, FIX_RESULT);
  await finalGrid.getByRole('gridcell', { name: ERROR_CELL, exact: true }).click();
  await expect(formulaBar(page)).toHaveValue(FIX_FORMULA);
  await expectGridCell(finalGrid, DEPENDENT_CELL, DEPENDENT_RESULT);
  await expectGridCells(finalGrid, WORKFLOW_VALUES);
});

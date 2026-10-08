const { test, expect } = require('@playwright/test');

// ARC_BENCH_SEED: req_4_1_1_q3_sales_basic_formulas.json

const WORKBOOK_NAME = 'Q3 Sales';

function grid(page) {
  return page.getByRole('grid', { name: 'Worksheet grid', exact: true });
}

function formulaBar(page) {
  return page.getByLabel('Formula bar', { exact: true });
}

async function openWorkbook(page) {
  await page.goto('/');
  await page.getByRole('link', { name: WORKBOOK_NAME, exact: true }).click();
  const g = grid(page);
  await expect(g).toBeVisible();
  return g;
}

async function expectCells(g, values) {
  for (const [coord, text] of Object.entries(values)) {
    await expect(g.getByRole('gridcell', { name: coord, exact: true })).toHaveText(text);
  }
}

async function expectFormulaInBar(page, coord, formula) {
  await grid(page).getByRole('gridcell', { name: coord, exact: true }).click();
  await expect(formulaBar(page)).toHaveValue(formula);
}

async function insertRowAboveRow1(page) {
  const g = grid(page);
  const targetRow = g.getByRole('rowheader', { name: '1', exact: true });
  await expect(targetRow).toBeVisible();
  await targetRow.click({ button: 'right' });
  await page.getByRole('menuitem', { name: 'Insert 1 row above', exact: true }).click();
}

test('inserting a row above row 1 shifts the source values and formulas down and displays the adjusted formulas with recalculated results', async ({ page }) => {
  const g = await openWorkbook(page);
  await expectCells(g, { A1: '2', B1: '3', C1: '5', C2: '10' });
  await insertRowAboveRow1(page);
  await expectCells(g, {
    A1: '',
    B1: '',
    C1: '',
    A2: '2',
    B2: '3',
    C2: '5',
    C3: '10',
  });
  await expectFormulaInBar(page, 'C2', '=A2+B2');
  await expectFormulaInBar(page, 'C3', '=C2*2');
});

test('after refreshing, the shifted values, adjusted formulas, and recalculated results persist', async ({ page }) => {
  const g = await openWorkbook(page);
  await insertRowAboveRow1(page);
  await expectCells(g, {
    A2: '2',
    B2: '3',
    C2: '5',
    C3: '10',
  });
  await page.reload();
  const reloaded = grid(page);
  await expect(reloaded).toBeVisible();
  await expectCells(reloaded, {
    A1: '',
    B1: '',
    C1: '',
    A2: '2',
    B2: '3',
    C2: '5',
    C3: '10',
  });
  await expectFormulaInBar(page, 'C2', '=A2+B2');
  await expectFormulaInBar(page, 'C3', '=C2*2');
});

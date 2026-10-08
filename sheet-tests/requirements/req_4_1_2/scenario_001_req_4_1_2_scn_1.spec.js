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

function grid(page) {
  return page.getByRole('grid', { name: 'Worksheet grid', exact: true });
}

function formulaBar(page) {
  return page.getByLabel('Formula bar', { exact: true });
}

async function openWorkbook(page) {
  await page.goto('/');
  await page.getByRole('link', { name: WORKBOOK_NAME, exact: true }).click();
  await expect(grid(page)).toBeVisible();
}

async function expectGridCells(g, values) {
  for (const [coord, text] of Object.entries(values)) {
    await expect(g.getByRole('gridcell', { name: coord, exact: true })).toHaveText(text);
  }
}

async function expectFormulaState(page, g, entries) {
  for (const [coord, formula] of Object.entries(entries)) {
    await g.getByRole('gridcell', { name: coord, exact: true }).click();
    await expect(formulaBar(page)).toHaveValue(formula);
  }
}

async function copyCellTo(page, g, source, target) {
  await g.getByRole('gridcell', { name: source, exact: true }).click();
  await page.keyboard.press('Control+C');
  await g.getByRole('gridcell', { name: target, exact: true }).click();
  await page.keyboard.press('Control+V');
}

test('copying the formula =A1+B1 from C1 to D1 and =C1*2 from C2 to C3 adjusts relative references and recalculates results while the sources stay unchanged', async ({ page }) => {
  await openWorkbook(page);
  const g = grid(page);
  await expectGridCells(g, SEEDED_CELLS);
  await expectFormulaState(page, g, SEEDED_FORMULAS);

  await copyCellTo(page, g, 'C1', 'D1');
  await copyCellTo(page, g, 'C2', 'C3');

  await expectGridCells(g, {
    A1: '2',
    B1: '3',
    C1: '5',
    C2: '10',
    D1: '8',
    C3: '20',
  });
  await expectFormulaState(page, g, {
    C1: '=A1+B1',
    C2: '=C1*2',
    D1: '=B1+C1',
    C3: '=C2*2',
  });
});

test('the adjusted target formulas, their recalculated results, and the unchanged source formulas persist after refreshing the page', async ({ page }) => {
  await openWorkbook(page);
  const g = grid(page);
  await copyCellTo(page, g, 'C1', 'D1');
  await copyCellTo(page, g, 'C2', 'C3');
  await expectGridCells(g, { D1: '8', C3: '20' });

  await page.reload();
  const reloaded = grid(page);
  await expect(reloaded).toBeVisible();
  await expectGridCells(reloaded, {
    A1: '2',
    B1: '3',
    C1: '5',
    C2: '10',
    D1: '8',
    C3: '20',
  });
  await expectFormulaState(page, reloaded, {
    C1: '=A1+B1',
    C2: '=C1*2',
    D1: '=B1+C1',
    C3: '=C2*2',
  });
});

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

test('editing the seeded source cells A1 and B1 recalculates the direct dependent =A1+B1 and the indirect dependent =C1*2 in dependency order while each formula bar keeps its original formula', async ({ page }) => {
  const g = await openWorkbook(page);
  await expectCells(g, { A1: '2', B1: '3', C1: '5', C2: '10' });

  await g.getByRole('gridcell', { name: 'A1', exact: true }).dblclick();
  const a1Editor = page.getByRole('textbox', { name: 'Edit A1', exact: true });
  await expect(a1Editor).toBeVisible();
  await a1Editor.fill('1200');
  await a1Editor.press('Enter');

  await g.getByRole('gridcell', { name: 'B1', exact: true }).click();
  await formulaBar(page).fill('800');
  await formulaBar(page).press('Enter');

  await expectCells(g, { A1: '1200', B1: '800', C1: '2000', C2: '4000' });
  await expectFormulaInBar(page, 'C1', '=A1+B1');
  await expectFormulaInBar(page, 'C2', '=C1*2');
});

test('after refreshing, the recalculated results stay consistent with the new source values and no pre-change results are shown', async ({ page }) => {
  const g = await openWorkbook(page);
  await expectCells(g, { A1: '2', B1: '3', C1: '5', C2: '10' });

  await g.getByRole('gridcell', { name: 'A1', exact: true }).dblclick();
  const a1Editor = page.getByRole('textbox', { name: 'Edit A1', exact: true });
  await expect(a1Editor).toBeVisible();
  await a1Editor.fill('1200');
  await a1Editor.press('Enter');

  await g.getByRole('gridcell', { name: 'B1', exact: true }).click();
  await formulaBar(page).fill('800');
  await formulaBar(page).press('Enter');

  await expectCells(g, { A1: '1200', B1: '800', C1: '2000', C2: '4000' });
  await page.reload();
  const reloaded = grid(page);
  await expect(reloaded).toBeVisible();
  await expectCells(reloaded, { A1: '1200', B1: '800', C1: '2000', C2: '4000' });
  await expectFormulaInBar(page, 'C1', '=A1+B1');
  await expectFormulaInBar(page, 'C2', '=C1*2');
});

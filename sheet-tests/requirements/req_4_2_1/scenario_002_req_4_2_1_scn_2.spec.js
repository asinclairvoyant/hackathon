const { test, expect } = require('@playwright/test');

// ARC_BENCH_SEED: req_4_1_1_q3_sales_basic_formulas.json

const WORKBOOK_NAME = 'Q3 Sales';
const CLIPBOARD_TEXT = '1200\t800';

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

async function seedExternalClipboard(page, context) {
  await context.grantPermissions(['clipboard-read', 'clipboard-write']);
  await page.evaluate(async (text) => {
    await navigator.clipboard.writeText(text);
  }, CLIPBOARD_TEXT);
}

async function pasteOverSourceCells(page, context) {
  await seedExternalClipboard(page, context);
  await grid(page).getByRole('gridcell', { name: 'A1', exact: true }).click();
  await page.keyboard.press('Control+V');
}

test('pasting new source values over A1:B1 recalculates the direct dependent =A1+B1 and the indirect dependent =C1*2 in dependency order', async ({ page, context }) => {
  const g = await openWorkbook(page);
  await expectCells(g, { A1: '2', B1: '3', C1: '5', C2: '10' });
  await pasteOverSourceCells(page, context);
  await expectCells(g, { A1: '1200', B1: '800', C1: '2000', C2: '4000' });
  await expectFormulaInBar(page, 'C1', '=A1+B1');
  await expectFormulaInBar(page, 'C2', '=C1*2');
});

test('the pasted source values and the recalculated formula results persist after refreshing the page', async ({ page, context }) => {
  const g = await openWorkbook(page);
  await pasteOverSourceCells(page, context);
  await expectCells(g, { A1: '1200', B1: '800', C1: '2000', C2: '4000' });
  await page.reload();
  const reloaded = grid(page);
  await expect(reloaded).toBeVisible();
  await expectCells(reloaded, { A1: '1200', B1: '800', C1: '2000', C2: '4000' });
  await expectFormulaInBar(page, 'C1', '=A1+B1');
  await expectFormulaInBar(page, 'C2', '=C1*2');
});

const { test, expect } = require('@playwright/test');

// ARC_BENCH_SEED: req_5_1_2_q3_sales_filter.json

const WORKBOOK_NAME = 'Q3 Sales';

const SEEDED_CELLS = {
  A1: 'Region',
  B1: 'Sales',
  C1: 'Status',
  A2: 'East',
  B2: '1200',
  C2: 'Open',
  A3: 'North',
  B3: '800',
  C3: 'Closed',
  A4: 'South',
  B4: '700',
  C4: 'Open',
};

const PASTE_MESSAGE = 'Please select one of the following values: Open, Closed';

const TARGET_COORDS = ['D1', 'E1', 'D2', 'E2'];

function grid(page) {
  return page.getByRole('grid', { name: 'Worksheet grid', exact: true });
}

function cell(g, coord) {
  return g.getByRole('gridcell', { name: coord, exact: true });
}

async function openWorkbook(page) {
  await page.goto('/');
  await page.getByRole('link', { name: WORKBOOK_NAME, exact: true }).click();
  const g = grid(page);
  await expect(g).toBeVisible();
  return g;
}

async function expectSeededCells(g) {
  for (const [coord, value] of Object.entries(SEEDED_CELLS)) {
    await expect(cell(g, coord)).toHaveText(value);
  }
}

async function dragSelect(page, g, from, to) {
  const fromBox = await cell(g, from).boundingBox();
  const toBox = await cell(g, to).boundingBox();
  await page.mouse.move(fromBox.x + fromBox.width / 2, fromBox.y + fromBox.height / 2);
  await page.mouse.down();
  await page.mouse.move(toBox.x + toBox.width / 2, toBox.y + toBox.height / 2, { steps: 8 });
  await page.mouse.up();
}

async function openDataValidationDialog(page) {
  await page.getByRole('button', { name: 'Data', exact: true }).click();
  await page.getByRole('menuitem', { name: 'Data validation', exact: true }).click();
  await expect(page.getByRole('dialog', { name: 'Data validation', exact: true })).toBeVisible();
}

async function selectRuleType(page, ruleType) {
  const combo = page.getByRole('combobox', { name: 'Rule type', exact: true });
  await combo.click();
  await page.getByRole('option', { name: ruleType, exact: true }).click();
}

async function saveRule(page) {
  await page.getByRole('button', { name: 'Save', exact: true }).click();
  await expect(page.getByRole('dialog', { name: 'Data validation', exact: true })).toBeHidden();
}

async function setDropdownRule(page, g, from, to, allowedValues) {
  await dragSelect(page, g, from, to);
  await openDataValidationDialog(page);
  await selectRuleType(page, 'Dropdown');
  await page.getByRole('textbox', { name: 'Allowed values', exact: true }).fill(allowedValues);
  await saveRule(page);
}

async function expectTargetsEmpty(g) {
  for (const coord of TARGET_COORDS) {
    await expect(cell(g, coord)).toHaveText('');
  }
}

test('pasting a copied range with invalid dropdown values into D1:E2 is rejected, all targets keep their original empty values, and the source range stays unchanged', async ({ page }) => {
  const g = await openWorkbook(page);
  await expectSeededCells(g);
  await setDropdownRule(page, g, 'D1', 'E2', 'Open, Closed');
  await dragSelect(page, g, 'A2', 'B3');
  await page.keyboard.press('Control+C');
  await cell(g, 'D1').click();
  await page.keyboard.press('Control+V');
  await expect(page.getByText(PASTE_MESSAGE)).toBeVisible();
  await expectTargetsEmpty(g);
  await expect(cell(g, 'A2')).toHaveText('East');
  await expect(cell(g, 'B2')).toHaveText('1200');
  await expect(cell(g, 'A3')).toHaveText('North');
  await expect(cell(g, 'B3')).toHaveText('800');
});

test('after the rejected paste and a refresh, the target D1:E2 stays empty and the seeded A1:C6 values remain persisted', async ({ page }) => {
  const g = await openWorkbook(page);
  await setDropdownRule(page, g, 'D1', 'E2', 'Open, Closed');
  await dragSelect(page, g, 'A2', 'B3');
  await page.keyboard.press('Control+C');
  await cell(g, 'D1').click();
  await page.keyboard.press('Control+V');
  await expect(page.getByText(PASTE_MESSAGE)).toBeVisible();
  await page.reload();
  const reloaded = grid(page);
  await expect(reloaded).toBeVisible();
  await expectTargetsEmpty(reloaded);
  await expectSeededCells(reloaded);
});

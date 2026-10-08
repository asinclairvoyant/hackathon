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

const BETWEEN_MESSAGE = 'Please enter a number between 0 and 2000';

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

async function setNumberRule(page, g, from, to, min, max) {
  await dragSelect(page, g, from, to);
  await openDataValidationDialog(page);
  await selectRuleType(page, 'Number range');
  await page.getByRole('textbox', { name: 'Minimum', exact: true }).fill(String(min));
  await page.getByRole('textbox', { name: 'Maximum', exact: true }).fill(String(max));
  await saveRule(page);
}

async function editCell(page, g, coord, value) {
  await cell(g, coord).dblclick();
  const editor = page.getByRole('textbox', { name: `Edit ${coord}`, exact: true });
  await expect(editor).toBeVisible();
  await editor.fill(value);
  await editor.press('Enter');
}

test('setting a Number range rule on B2:B4 with minimum 0 and maximum 2000 saves an inclusive rule and closes the dialog', async ({ page }) => {
  const g = await openWorkbook(page);
  await expectSeededCells(g);
  await setNumberRule(page, g, 'B2', 'B4', 0, 2000);
  await expect(page.getByRole('dialog', { name: 'Data validation', exact: true })).toBeHidden();
  await expect(cell(g, 'B2')).toHaveText('1200');
  await expect(cell(g, 'B3')).toHaveText('800');
});

test('a boundary value of 2000 is accepted while 3000 entered through the formula bar is rejected with the between message and the original value remains', async ({ page }) => {
  const g = await openWorkbook(page);
  await setNumberRule(page, g, 'B2', 'B4', 0, 2000);
  await editCell(page, g, 'B2', '2000');
  await expect(cell(g, 'B2')).toHaveText('2000');
  await editCell(page, g, 'B2', '1200');
  await expect(cell(g, 'B2')).toHaveText('1200');
  await cell(g, 'B3').click();
  const bar = page.getByLabel('Formula bar', { exact: true });
  await bar.fill('3000');
  await bar.press('Enter');
  await expect(page.getByText(BETWEEN_MESSAGE)).toBeVisible();
  await expect(cell(g, 'B3')).toHaveText('800');
});

test('the number rule stays active after refresh and the seeded A1:C6 values remain persisted', async ({ page }) => {
  const g = await openWorkbook(page);
  await setNumberRule(page, g, 'B2', 'B4', 0, 2000);
  await page.reload();
  const reloaded = grid(page);
  await expect(reloaded).toBeVisible();
  await expectSeededCells(reloaded);
  await cell(reloaded, 'B3').click();
  const bar = page.getByLabel('Formula bar', { exact: true });
  await bar.fill('3000');
  await bar.press('Enter');
  await expect(page.getByText(BETWEEN_MESSAGE)).toBeVisible();
  await expect(cell(reloaded, 'B3')).toHaveText('800');
});

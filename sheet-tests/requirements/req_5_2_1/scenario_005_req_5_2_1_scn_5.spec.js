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

const TRIMMED_MESSAGE = 'Please select one of the following values: East, North';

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

async function editCell(page, g, coord, value) {
  await cell(g, coord).dblclick();
  const editor = page.getByRole('textbox', { name: `Edit ${coord}`, exact: true });
  await expect(editor).toBeVisible();
  await editor.fill(value);
  await editor.press('Enter');
}

test('reopening an existing dropdown rule prefills the dialog with the saved rule parameters and shows a Delete rule button', async ({ page }) => {
  const g = await openWorkbook(page);
  await setDropdownRule(page, g, 'A2', 'A3', 'East, North, South');
  await dragSelect(page, g, 'A2', 'A3');
  await openDataValidationDialog(page);
  await expect(page.getByRole('textbox', { name: 'Allowed values', exact: true })).toHaveValue('East, North, South');
  await expect(page.getByRole('button', { name: 'Delete rule', exact: true })).toBeVisible();
});

test('saving a modified dropdown rule makes the new parameters effective immediately without changing existing cell values', async ({ page }) => {
  const g = await openWorkbook(page);
  await setDropdownRule(page, g, 'A2', 'A3', 'East, North, South');
  await dragSelect(page, g, 'A2', 'A3');
  await openDataValidationDialog(page);
  await page.getByRole('textbox', { name: 'Allowed values', exact: true }).fill('East, North');
  await saveRule(page);
  await expect(cell(g, 'A2')).toHaveText('East');
  await expect(cell(g, 'A3')).toHaveText('North');
  await editCell(page, g, 'A2', 'South');
  await expect(page.getByText(TRIMMED_MESSAGE)).toBeVisible();
  await expect(cell(g, 'A2')).toHaveText('East');
});

test('deleting the rule removes the constraint and closes the dialog without changing existing cell values', async ({ page }) => {
  const g = await openWorkbook(page);
  await setDropdownRule(page, g, 'A2', 'A3', 'East, North, South');
  await dragSelect(page, g, 'A2', 'A3');
  await openDataValidationDialog(page);
  await page.getByRole('button', { name: 'Delete rule', exact: true }).click();
  await expect(page.getByRole('dialog', { name: 'Data validation', exact: true })).toBeHidden();
  await expect(cell(g, 'A2')).toHaveText('East');
  await expect(cell(g, 'A3')).toHaveText('North');
  await editCell(page, g, 'A2', 'South');
  await expect(cell(g, 'A2')).toHaveText('South');
});

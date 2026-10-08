const { test, expect } = require('@playwright/test');

// ARC_BENCH_SEED: req_1_1_1_q3_sales.json

const WORKBOOK_NAME = 'empty-fields';
const FILE_NAME = 'empty-fields.csv';

const EMPTY_FIELDS_CSV = [
  'Region,East,West',
  'North,1200,',
  ',800,South',
].join('\n');

async function importEmptyFieldsCsv(page) {
  await page.goto('/');
  const importButton = page.getByRole('button', { name: 'Import CSV', exact: true });
  await expect(importButton).toBeVisible();
  await importButton.click();
  const dialog = page.getByRole('dialog', { name: 'Import CSV', exact: true });
  await expect(dialog).toBeVisible();
  await dialog.getByLabel('CSV file', { exact: true }).setInputFiles({
    name: FILE_NAME,
    mimeType: 'text/csv',
    buffer: Buffer.from(EMPTY_FIELDS_CSV, 'utf8'),
  });
  await dialog.getByRole('button', { name: 'Confirm import', exact: true }).click();
}

async function expectEmptyFieldsGrid(page) {
  const grid = page.getByRole('grid', { name: 'Worksheet grid', exact: true });
  await expect(grid).toBeVisible();
  await expect(page.getByRole('tab', { name: 'Sheet1', exact: true })).toHaveAttribute('aria-selected', 'true');
  const expectedCells = {
    A1: 'Region',
    B1: 'East',
    C1: 'West',
    A2: 'North',
    B2: '1200',
    C2: '',
    A3: '',
    B3: '800',
    C3: 'South',
  };
  for (const [coord, text] of Object.entries(expectedCells)) {
    await expect(grid.getByRole('gridcell', { name: coord, exact: true })).toHaveText(text);
  }
}

test('importing a CSV preserves empty fields and the original row and column order', async ({ page }) => {
  await importEmptyFieldsCsv(page);
  await expect(page.getByText(WORKBOOK_NAME, { exact: true }).first()).toBeVisible();
  await expectEmptyFieldsGrid(page);
});

test('the imported grid keeps empty fields and row and column order after refresh and reopening', async ({ page }) => {
  await importEmptyFieldsCsv(page);
  await expectEmptyFieldsGrid(page);
  await page.reload();
  await expectEmptyFieldsGrid(page);
  await page.goto('/');
  await expect(page.getByRole('link', { name: WORKBOOK_NAME, exact: true })).toBeVisible();
  await page.getByRole('link', { name: WORKBOOK_NAME, exact: true }).click();
  await expectEmptyFieldsGrid(page);
});

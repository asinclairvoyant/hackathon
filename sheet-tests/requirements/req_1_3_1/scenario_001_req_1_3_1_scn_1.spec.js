const { test, expect } = require('@playwright/test');

// ARC_BENCH_SEED: req_1_1_1_q3_sales.json

const WORKBOOK_NAME = 'utf8-region-sales';
const FILE_NAME = 'utf8-region-sales.csv';

const UTF8_CSV = [
  'Region,Amount,Note',
  'East,1200,增长',
  'North,800,Growth',
].join('\n');

async function openImportDialog(page) {
  await page.goto('/');
  const importButton = page.getByRole('button', { name: 'Import CSV', exact: true });
  await expect(importButton).toBeVisible();
  await importButton.click();
  const dialog = page.getByRole('dialog', { name: 'Import CSV', exact: true });
  await expect(dialog).toBeVisible();
  return dialog;
}

async function importCsv(page, fileName, csvText) {
  const dialog = await openImportDialog(page);
  await dialog.getByLabel('CSV file', { exact: true }).setInputFiles({
    name: fileName,
    mimeType: 'text/csv',
    buffer: Buffer.from(csvText, 'utf8'),
  });
  await dialog.getByRole('button', { name: 'Confirm import', exact: true }).click();
}

async function expectImportedGrid(page) {
  const grid = page.getByRole('grid', { name: 'Worksheet grid', exact: true });
  await expect(grid).toBeVisible();
  await expect(grid).toHaveAttribute('aria-multiselectable', 'true');
  await expect(page.getByRole('tab', { name: 'Sheet1', exact: true })).toHaveAttribute('aria-selected', 'true');
  const expectedCells = {
    A1: 'Region',
    B1: 'Amount',
    C1: 'Note',
    A2: 'East',
    B2: '1200',
    C2: '增长',
    A3: 'North',
    B3: '800',
    C3: 'Growth',
  };
  for (const [coord, text] of Object.entries(expectedCells)) {
    await expect(grid.getByRole('gridcell', { name: coord, exact: true })).toHaveText(text);
  }
}

test('importing a UTF-8 CSV opens Sheet1 with the complete rows, columns, and original text in order', async ({ page }) => {
  await importCsv(page, FILE_NAME, UTF8_CSV);
  await expect(page.getByText(WORKBOOK_NAME, { exact: true }).first()).toBeVisible();
  await expectImportedGrid(page);
});

test('the imported UTF-8 workbook keeps its full grid content after refresh and reopening from the home page', async ({ page }) => {
  await importCsv(page, FILE_NAME, UTF8_CSV);
  await expectImportedGrid(page);
  await page.reload();
  await expectImportedGrid(page);
  await page.goto('/');
  await expect(page.getByRole('link', { name: 'Q3 Sales', exact: true })).toBeVisible();
  await expect(page.getByRole('link', { name: WORKBOOK_NAME, exact: true })).toBeVisible();
  await expect(page.getByRole('link', { name: FILE_NAME, exact: true })).toHaveCount(0);
  await page.getByRole('link', { name: WORKBOOK_NAME, exact: true }).click();
  await expectImportedGrid(page);
});

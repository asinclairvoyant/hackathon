const { test, expect } = require('@playwright/test');

// ARC_BENCH_SEED: req_1_1_1_q3_sales.json

const FILE_NAME = 'broken-quote.csv';
const WOULD_BE_WORKBOOK_NAME = 'broken-quote';

const INVALID_CSV = [
  'Region,Amount',
  'East,"1200',
].join('\n');

async function attemptInvalidImport(page) {
  await page.goto('/');
  const importButton = page.getByRole('button', { name: 'Import CSV', exact: true });
  await expect(importButton).toBeVisible();
  await importButton.click();
  const dialog = page.getByRole('dialog', { name: 'Import CSV', exact: true });
  await expect(dialog).toBeVisible();
  await dialog.getByLabel('CSV file', { exact: true }).setInputFiles({
    name: FILE_NAME,
    mimeType: 'text/csv',
    buffer: Buffer.from(INVALID_CSV, 'utf8'),
  });
  await dialog.getByRole('button', { name: 'Confirm import', exact: true }).click();
  return dialog;
}

test('a quoted field without a closing quote rejects the import with the required message beside the file control', async ({ page }) => {
  const dialog = await attemptInvalidImport(page);
  await expect(dialog.getByText('Invalid CSV file format. Import failed.', { exact: true })).toBeVisible();
  await expect(dialog.getByRole('button', { name: 'Confirm import', exact: true })).toBeVisible();
  await expect(page.getByRole('grid', { name: 'Worksheet grid', exact: true })).toHaveCount(0);
});

test('a failed CSV import leaves no workbook link and keeps the seeded workbook unchanged', async ({ page }) => {
  await attemptInvalidImport(page);
  await page.goto('/');
  await expect(page.getByRole('link', { name: 'Q3 Sales', exact: true })).toBeVisible();
  await expect(page.getByRole('link', { name: WOULD_BE_WORKBOOK_NAME, exact: true })).toHaveCount(0);
  await expect(page.getByRole('link')).toHaveCount(1);
  await page.getByRole('link', { name: 'Q3 Sales', exact: true }).click();
  const grid = page.getByRole('grid', { name: 'Worksheet grid', exact: true });
  await expect(grid.getByRole('gridcell', { name: 'A1', exact: true })).toHaveText('Region');
});

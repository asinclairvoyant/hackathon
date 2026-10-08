const { test, expect } = require('@playwright/test');

// ARC_BENCH_SEED: req_1_1_1_q3_sales.json

const WORKBOOK_NAME = 'quoted-fields';
const FILE_NAME = 'quoted-fields.csv';

const QUOTED_CSV = [
  'Name,Details',
  '"East, Inc.","He said ""hello"""',
  'North,"First line',
  'Second line"',
].join('\n');

async function importQuotedCsv(page) {
  await page.goto('/');
  const importButton = page.getByRole('button', { name: 'Import CSV', exact: true });
  await expect(importButton).toBeVisible();
  await importButton.click();
  const dialog = page.getByRole('dialog', { name: 'Import CSV', exact: true });
  await expect(dialog).toBeVisible();
  await dialog.getByLabel('CSV file', { exact: true }).setInputFiles({
    name: FILE_NAME,
    mimeType: 'text/csv',
    buffer: Buffer.from(QUOTED_CSV, 'utf8'),
  });
  await dialog.getByRole('button', { name: 'Confirm import', exact: true }).click();
}

async function expectQuotedGrid(page) {
  const grid = page.getByRole('grid', { name: 'Worksheet grid', exact: true });
  await expect(grid).toBeVisible();
  await expect(page.getByRole('tab', { name: 'Sheet1', exact: true })).toHaveAttribute('aria-selected', 'true');
  await expect(grid.getByRole('gridcell', { name: 'A1', exact: true })).toHaveText('Name');
  await expect(grid.getByRole('gridcell', { name: 'B1', exact: true })).toHaveText('Details');
  await expect(grid.getByRole('gridcell', { name: 'A2', exact: true })).toHaveText('East, Inc.');
  await expect(grid.getByRole('gridcell', { name: 'B2', exact: true })).toHaveText('He said "hello"');
  await expect(grid.getByRole('gridcell', { name: 'A3', exact: true })).toHaveText('North');
  const multiline = grid.getByRole('gridcell', { name: 'B3', exact: true });
  await expect(multiline).toBeVisible();
  const multilineText = (await multiline.textContent()) || '';
  expect(multilineText).toContain('First line');
  expect(multilineText).toContain('Second line');
  expect(multilineText).toContain('\n');
}

test('importing a CSV preserves commas enclosed in quotes, escaped quote pairs, and line breaks within fields', async ({ page }) => {
  await importQuotedCsv(page);
  await expect(page.getByText(WORKBOOK_NAME, { exact: true }).first()).toBeVisible();
  await expectQuotedGrid(page);
});

test('the quoted, escaped, and multiline field values remain unchanged after refresh and reopening', async ({ page }) => {
  await importQuotedCsv(page);
  await expectQuotedGrid(page);
  await page.reload();
  await expectQuotedGrid(page);
  await page.goto('/');
  await expect(page.getByRole('link', { name: WORKBOOK_NAME, exact: true })).toBeVisible();
  await page.getByRole('link', { name: WORKBOOK_NAME, exact: true }).click();
  await expectQuotedGrid(page);
});

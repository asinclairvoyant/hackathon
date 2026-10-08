const { test, expect } = require('@playwright/test');
const fs = require('fs');

// ARC_BENCH_SEED: req_1_1_1_q3_sales.json

async function openQ3Sales(page) {
  await page.goto('/');
  const workbookLink = page.getByRole('link', { name: 'Q3 Sales', exact: true });
  await expect(workbookLink).toBeVisible();
  await workbookLink.click();
  const grid = page.getByRole('grid', { name: 'Worksheet grid', exact: true });
  await expect(grid).toBeVisible();
  await expect(grid.getByRole('gridcell', { name: 'A1', exact: true })).toHaveText('Region');
}

async function enterCellValue(page, coordinate, value) {
  const grid = page.getByRole('grid', { name: 'Worksheet grid', exact: true });
  const cell = grid.getByRole('gridcell', { name: coordinate, exact: true });
  await cell.click();
  await page.keyboard.type(value);
  await page.keyboard.press('Enter');
}

async function enterMultiLineCell(page, coordinate, lines) {
  const grid = page.getByRole('grid', { name: 'Worksheet grid', exact: true });
  const cell = grid.getByRole('gridcell', { name: coordinate, exact: true });
  await cell.click();
  await page.keyboard.type(lines[0]);
  await page.keyboard.press('Control+Enter');
  await page.keyboard.type(lines[1]);
  await page.keyboard.press('Enter');
}

async function enterSalesData(page) {
  await enterCellValue(page, 'A2', 'East');
  await enterCellValue(page, 'B2', '1200');
  await enterCellValue(page, 'A3', 'North');
  await enterCellValue(page, 'B3', '800');
}

function normalizeCsv(text) {
  return text.replace(/\r\n/g, '\n').replace(/\n$/, '');
}

async function exportedCsvText(page) {
  const downloadPromise = page.waitForEvent('download');
  await page.getByRole('button', { name: 'Export CSV', exact: true }).click();
  const download = await downloadPromise;
  expect(download.suggestedFilename()).toMatch(/\.csv$/i);
  const filePath = await download.path();
  return fs.readFileSync(filePath, 'utf8');
}

test('text containing commas, quotes, and line breaks stays visible as entered in the grid', async ({ page }) => {
  await openQ3Sales(page);
  await enterSalesData(page);
  await enterCellValue(page, 'B4', 'East, US');
  await enterCellValue(page, 'C4', 'Say "hi"');
  await enterMultiLineCell(page, 'D4', ['Line one', 'Line two']);
  const grid = page.getByRole('grid', { name: 'Worksheet grid', exact: true });
  await expect(grid.getByRole('gridcell', { name: 'B4', exact: true })).toHaveText('East, US');
  await expect(grid.getByRole('gridcell', { name: 'C4', exact: true })).toHaveText('Say "hi"');
  const d4 = grid.getByRole('gridcell', { name: 'D4', exact: true });
  await expect(d4).toContainText('Line one');
  await expect(d4).toContainText('Line two');
});

test('the exported CSV escapes commas, quotes, and line breaks and preserves empty cells in the used range', async ({ page }) => {
  await openQ3Sales(page);
  await enterSalesData(page);
  await enterCellValue(page, 'B4', 'East, US');
  await enterCellValue(page, 'C4', 'Say "hi"');
  await enterMultiLineCell(page, 'D4', ['Line one', 'Line two']);
  const csv = normalizeCsv(await exportedCsvText(page));
  expect(csv).toBe('Region,,,\nEast,1200,,\nNorth,800,,\n,"East, US","Say ""hi""","Line one\nLine two"');
});

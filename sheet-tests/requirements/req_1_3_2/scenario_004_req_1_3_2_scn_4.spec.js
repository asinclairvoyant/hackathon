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

async function enterSalesData(page) {
  await enterCellValue(page, 'A2', 'East');
  await enterCellValue(page, 'B2', '1200');
  await enterCellValue(page, 'A3', 'North');
  await enterCellValue(page, 'B3', '800');
}

async function selectCell(page, coordinate) {
  const grid = page.getByRole('grid', { name: 'Worksheet grid', exact: true });
  await grid.getByRole('gridcell', { name: coordinate, exact: true }).click();
}

async function visibleTextboxValues(page) {
  const textboxes = page.getByRole('textbox');
  const count = await textboxes.count();
  const values = [];
  for (let index = 0; index < count; index += 1) {
    const textbox = textboxes.nth(index);
    if (await textbox.isVisible()) {
      values.push(await textbox.inputValue());
    }
  }
  return values;
}

async function gridText(page) {
  return page.getByRole('grid', { name: 'Worksheet grid', exact: true }).innerText();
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

test('exporting CSV does not change the active worksheet, grid values, or formula bar content', async ({ page }) => {
  await openQ3Sales(page);
  await enterSalesData(page);
  await selectCell(page, 'B3');
  const sheet1Tab = page.getByRole('tab', { name: 'Sheet1', exact: true });
  await expect(sheet1Tab).toHaveAttribute('aria-selected', 'true');
  const beforeGrid = await gridText(page);
  const beforeBar = await visibleTextboxValues(page);

  const csv = normalizeCsv(await exportedCsvText(page));
  expect(csv).toBe('Region,\nEast,1200\nNorth,800');

  await expect(sheet1Tab).toHaveAttribute('aria-selected', 'true');
  expect(await gridText(page)).toBe(beforeGrid);
  expect(await visibleTextboxValues(page)).toEqual(beforeBar);
});

test('after export the workbook keeps the same values and active worksheet after refresh and reopening from the home page', async ({ page }) => {
  await openQ3Sales(page);
  await enterSalesData(page);
  await exportedCsvText(page);

  const grid = page.getByRole('grid', { name: 'Worksheet grid', exact: true });
  const sheet1Tab = page.getByRole('tab', { name: 'Sheet1', exact: true });
  await expect(sheet1Tab).toHaveAttribute('aria-selected', 'true');
  await expect(grid.getByRole('gridcell', { name: 'A1', exact: true })).toHaveText('Region');
  await expect(grid.getByRole('gridcell', { name: 'A2', exact: true })).toHaveText('East');
  await expect(grid.getByRole('gridcell', { name: 'B2', exact: true })).toHaveText('1200');
  await expect(grid.getByRole('gridcell', { name: 'A3', exact: true })).toHaveText('North');
  await expect(grid.getByRole('gridcell', { name: 'B3', exact: true })).toHaveText('800');

  await page.reload();
  await expect(sheet1Tab).toHaveAttribute('aria-selected', 'true');
  await expect(grid.getByRole('gridcell', { name: 'A1', exact: true })).toHaveText('Region');
  await expect(grid.getByRole('gridcell', { name: 'A2', exact: true })).toHaveText('East');
  await expect(grid.getByRole('gridcell', { name: 'B2', exact: true })).toHaveText('1200');
  await expect(grid.getByRole('gridcell', { name: 'A3', exact: true })).toHaveText('North');
  await expect(grid.getByRole('gridcell', { name: 'B3', exact: true })).toHaveText('800');

  await page.goto('/');
  await page.getByRole('link', { name: 'Q3 Sales', exact: true }).click();
  await expect(sheet1Tab).toHaveAttribute('aria-selected', 'true');
  await expect(grid.getByRole('gridcell', { name: 'A1', exact: true })).toHaveText('Region');
  await expect(grid.getByRole('gridcell', { name: 'A2', exact: true })).toHaveText('East');
  await expect(grid.getByRole('gridcell', { name: 'B2', exact: true })).toHaveText('1200');
  await expect(grid.getByRole('gridcell', { name: 'A3', exact: true })).toHaveText('North');
  await expect(grid.getByRole('gridcell', { name: 'B3', exact: true })).toHaveText('800');
});

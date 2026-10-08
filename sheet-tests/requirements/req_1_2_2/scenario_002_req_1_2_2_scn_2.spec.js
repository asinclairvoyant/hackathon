const { test, expect } = require('@playwright/test');

// ARC_BENCH_SEED: req_1_1_1_q3_sales.json

async function openQ3Sales(page) {
  await page.goto('/');
  const workbookLink = page.getByRole('link', { name: 'Q3 Sales', exact: true });
  await expect(workbookLink).toBeVisible();
  await workbookLink.click();
  await expect(page.getByText('Q3 Sales', { exact: true }).first()).toBeVisible();
}

async function expectSeededEditorState(page) {
  const sheet1Tab = page.getByRole('tab', { name: 'Sheet1', exact: true });
  await expect(sheet1Tab).toBeVisible();
  await expect(sheet1Tab).toHaveAttribute('aria-selected', 'true');
  const grid = page.getByRole('grid', { name: 'Worksheet grid', exact: true });
  await expect(grid).toBeVisible();
  const cellA1 = grid.getByRole('gridcell', { name: 'A1', exact: true });
  await expect(cellA1).toBeVisible();
  await expect(cellA1).toHaveText('Region');
}

async function submitName(page, value) {
  await page.getByRole('button', { name: 'Rename workbook', exact: true }).click();
  const nameInput = page.getByRole('textbox', { name: 'Workbook name', exact: true });
  await nameInput.fill(value);
  await page.getByRole('button', { name: 'Save', exact: true }).click();
}

test('an empty workbook name is rejected with the required error and the original name remains', async ({ page }) => {
  await openQ3Sales(page);
  await submitName(page, '');
  await expect(page.getByText('Workbook name cannot be empty', { exact: true })).toBeVisible();

  await page.reload();
  await expect(page.getByText('Q3 Sales', { exact: true }).first()).toBeVisible();
  await expectSeededEditorState(page);

  await page.goto('/');
  await expect(page.getByRole('link', { name: 'Q3 Sales', exact: true })).toBeVisible();
  await expect(page.getByRole('link', { name: 'Q3 Sales Report', exact: true })).toHaveCount(0);
});

test('a whitespace-only workbook name is trimmed to empty, rejected, and the seeded state stays unchanged', async ({ page }) => {
  await openQ3Sales(page);
  await submitName(page, '   ');
  await expect(page.getByText('Workbook name cannot be empty', { exact: true })).toBeVisible();

  await page.reload();
  await expect(page.getByText('Q3 Sales', { exact: true }).first()).toBeVisible();
  await expectSeededEditorState(page);

  await page.goto('/');
  const originalLink = page.getByRole('link', { name: 'Q3 Sales', exact: true });
  await expect(originalLink).toBeVisible();
  await originalLink.click();
  await expect(page.getByText('Q3 Sales', { exact: true }).first()).toBeVisible();
  await expectSeededEditorState(page);
});

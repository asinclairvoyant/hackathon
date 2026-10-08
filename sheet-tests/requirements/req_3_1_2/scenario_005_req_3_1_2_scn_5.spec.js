const { test, expect } = require('@playwright/test');

// ARC_BENCH_SEED: req_3_1_2_q3_sales_paste.json

const CLIPBOARD_TEXT = 'East\t1200\nNorth\t800';

function grid(page) {
  return page.getByRole('grid', { name: 'Worksheet grid', exact: true });
}

async function openQ3Sales(page) {
  await page.goto('/');
  const workbookLink = page.getByRole('link', { name: 'Q3 Sales', exact: true });
  await expect(workbookLink).toBeVisible();
  await workbookLink.click();
  await expect(grid(page)).toBeVisible();
}

async function seedExternalClipboard(page, context) {
  await context.grantPermissions(['clipboard-read', 'clipboard-write']);
  await page.evaluate(async (text) => {
    await navigator.clipboard.writeText(text);
  }, CLIPBOARD_TEXT);
}

async function expectSeededRange(page) {
  const g = grid(page);
  await expect(g.getByRole('gridcell', { name: 'A1', exact: true })).toHaveText('Item');
  await expect(g.getByRole('gridcell', { name: 'B1', exact: true })).toHaveText('Qty');
  await expect(g.getByRole('gridcell', { name: 'A2', exact: true })).toHaveText('Pen');
  await expect(g.getByRole('gridcell', { name: 'B2', exact: true })).toHaveText('4');
}

async function expectPastedRectangle(page) {
  const g = grid(page);
  await expect(g.getByRole('gridcell', { name: 'D1', exact: true })).toHaveText('East');
  await expect(g.getByRole('gridcell', { name: 'E1', exact: true })).toHaveText('1200');
  await expect(g.getByRole('gridcell', { name: 'D2', exact: true })).toHaveText('North');
  await expect(g.getByRole('gridcell', { name: 'E2', exact: true })).toHaveText('800');
}

test('Ctrl+V paste applies the full rectangle and the workbook entry reopens the pasted state', async ({ page, context, browser }) => {
  await openQ3Sales(page);
  await expectSeededRange(page);
  await seedExternalClipboard(page, context);
  await grid(page).getByRole('gridcell', { name: 'D1', exact: true }).click();
  await page.keyboard.press('Control+V');
  await expectPastedRectangle(page);
  await expectSeededRange(page);

  const editorUrl = page.url();
  const freshContext = await browser.newContext();
  const freshPage = await freshContext.newPage();
  await freshPage.goto(editorUrl);
  await expect(grid(freshPage)).toBeVisible();
  await expectPastedRectangle(freshPage);
  await expectSeededRange(freshPage);
  await freshContext.close();
});

test('the pasted D1:E2 rectangle persists after refreshing the page', async ({ page, context }) => {
  await openQ3Sales(page);
  await seedExternalClipboard(page, context);
  await grid(page).getByRole('gridcell', { name: 'D1', exact: true }).click();
  await page.keyboard.press('Control+V');
  await expectPastedRectangle(page);
  await page.reload();
  await expect(grid(page)).toBeVisible();
  await expectPastedRectangle(page);
  await expectSeededRange(page);
});

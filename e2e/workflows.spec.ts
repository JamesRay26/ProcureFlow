import { test, expect, Page } from '@playwright/test';
import AxeBuilder from '@axe-core/playwright';
import { PrismaClient } from '@prisma/client';
import { mkdirSync, writeFileSync } from 'node:fs';
import { createSessionToken, verifyAccessToken } from '../src/lib/session-token';

const db = new PrismaClient();
test.afterAll(() => db.$disconnect());
async function login(page: Page, role: string) {
  await page.goto('/'); await page.getByLabel('Email Address', { exact: true }).fill(`${role}@procureflow.com`);
  await page.getByLabel('Password', { exact: true }).fill('password123');
  await page.locator('form button[type=submit]').click(); await expect(page).toHaveURL(/\/dashboard$/);
}
async function audit(page: Page, name: string) {
  const result = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21aa']).analyze();
  mkdirSync('docs/verification/accessibility', { recursive: true });
  writeFileSync(`docs/verification/accessibility/${name}.json`, JSON.stringify({ url: new URL(page.url()).pathname, timestamp: new Date().toISOString(), violations: result.violations, passes: result.passes.length, incomplete: result.incomplete }, null, 2));
  expect(result.violations.map(value => ({ id: value.id, nodes: value.nodes.map(node => node.target) }))).toEqual([]);
}
async function capture(page: Page, name: string) {
  mkdirSync('docs/verification/screenshots', { recursive: true });
  await page.screenshot({ path: `docs/verification/screenshots/${name}.png`, fullPage: true });
}

test('invite-only login, password recovery, keyboard focus and public accessibility', async ({ page }) => {
  await page.goto('/'); await expect(page.getByRole('button', { name: 'Create Account', exact: true })).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Sign in with Google' })).toHaveCount(0);
  await page.keyboard.press('Tab'); await expect(page.getByRole('button', { name: 'Sign In', exact: true }).first()).toBeFocused();
  await audit(page, 'login');
  await capture(page, 'login');
  await page.getByRole('link', { name: 'Forgot password?' }).click(); await expect(page).toHaveURL(/forgot-password/);
  await audit(page, 'password-recovery');
  await page.getByLabel('Email address', { exact: true }).fill('staff@procureflow.com');
  await page.getByRole('button', { name: 'Send recovery link' }).click();
  await expect(page.getByRole('status')).toContainText('unavailable');
});

for (const role of ['admin', 'manager', 'staff', 'auditor']) {
  test(`${role}: actual browser session and role-scoped pages`, async ({ page }) => {
    const errors: string[] = []; page.on('pageerror', error => errors.push(error.message));
    await login(page, role);
    await expect(page.getByRole('heading', { name: 'ProcureFlow', exact: true }).first()).toBeVisible();
    await page.goto('/dashboard/inventory'); await expect(page.getByRole('heading', { name: 'Inventory Overview' })).toBeVisible();
    await capture(page, `inventory-${role}`);
    if (role === 'manager') await expect(page.getByRole('button', { name: 'Allocate stock', exact: true })).toBeVisible();
    else await expect(page.getByRole('button', { name: 'Allocate stock', exact: true })).toHaveCount(0);
    await page.goto('/dashboard/requests'); await expect(page.getByRole('heading', { name: 'Procurement Requests' })).toBeVisible();
    if (role === 'auditor') await expect(page.getByRole('link', { name: 'New Request', exact: true })).toHaveCount(0);
    if (role === 'staff') { await page.goto('/dashboard/approvals'); await expect(page.getByText('403', { exact: false }).first()).toBeVisible(); }
    await page.goto('/dashboard/audit-log');
    const download = page.waitForEvent('download'); await page.getByRole('link', { name: /Export filtered CSV/ }).click();
    expect((await download).suggestedFilename()).toBe('procureflow-audit.csv');
    expect(errors).toEqual([]);
  });
}

test('staff creates a request, manager returns it, requester corrects it, manager approves', async ({ browser }) => {
  const staff = await browser.newPage(); const manager = await browser.newPage();
  try {
    await login(staff, 'staff'); await staff.goto('/dashboard/requests/new');
    await staff.getByLabel('Item Name', { exact: true }).fill('LOG-SCAN-01');
    await staff.getByRole('option').filter({ hasText: 'LOG-SCAN-01' }).click();
    await staff.getByLabel('Quantity Needed', { exact: true }).fill('3');
    await staff.getByLabel('Justification', { exact: true }).fill('Browser acceptance workflow restock');
    await staff.getByRole('button', { name: 'Submit Request', exact: true }).click(); await expect(staff).toHaveURL(/\/dashboard\/requests$/);
    const req = await db.request.findFirstOrThrow({ where: { justification: 'Browser acceptance workflow restock' }, include: { item: true } });
    await login(manager, 'manager'); await manager.goto('/dashboard/approvals');
    await manager.getByPlaceholder('Search queue...').fill(req.id.slice(0, 8).toUpperCase());
    await manager.getByRole('button').filter({ hasText: req.id.slice(0, 8).toUpperCase() }).click();
    await manager.locator('textarea').fill('Please reduce to two units');
    await manager.getByRole('button', { name: /Return for Correction/i }).click();
    await expect.poll(async () => (await db.request.findUniqueOrThrow({ where: { id: req.id } })).status).toBe('RETURNED');
    await staff.goto(`/dashboard/requests/${req.id}`); await staff.getByLabel('Quantity', { exact: true }).fill('2');
    await staff.getByRole('button', { name: /Save & Resubmit/ }).click();
    await expect.poll(async () => (await db.request.findUniqueOrThrow({ where: { id: req.id } })).status).toBe('PENDING');
    await manager.goto('/dashboard/approvals'); await manager.getByPlaceholder('Search queue...').fill(req.id.slice(0, 8).toUpperCase());
    await manager.getByRole('button').filter({ hasText: req.id.slice(0, 8).toUpperCase() }).click();
    await manager.getByRole('button', { name: /^Approve/ }).click();
    await expect.poll(async () => (await db.request.findUniqueOrThrow({ where: { id: req.id } })).status).toBe('APPROVED');
    expect((await db.inventoryItem.findUniqueOrThrow({ where: { id: req.itemId } })).stock).toBe(req.item.stock);
  } finally { await staff.close(); await manager.close(); }
});

test('manager allocates physical stock through the UI', async ({ page }) => {
  await login(page, 'manager'); await page.goto('/dashboard/inventory');
  const item = await db.inventoryItem.findFirstOrThrow({ where: { sku: 'LOG-SCAN-01' } });
  await page.getByLabel('Item to allocate').selectOption(item.id); await page.getByLabel('Allocation quantity').fill('2');
  await page.getByRole('button', { name: 'Allocate stock', exact: true }).click();
  await expect(page.getByRole('status').filter({ hasText: 'Allocation recorded' })).toBeVisible();
  expect((await db.inventoryItem.findUniqueOrThrow({ where: { id: item.id } })).stock).toBe(item.stock - 2);
});

test('request search and status filters work with case-insensitive queries', async ({ page }) => {
  await login(page, 'staff'); await page.goto('/dashboard/requests');
  await page.getByLabel('Search requests', { exact: true }).last().fill('barcode');
  await page.getByLabel('Request status').selectOption('APPROVED');
  await page.getByRole('button', { name: 'Search / Filter' }).click();
  await expect(page.locator('tbody')).toContainText('Barcode');
  await expect(page.locator('tbody')).not.toContainText('Rejected');
});

for (const width of [1440, 768, 375]) {
  test(`responsive ${width}px: navigation, screenshot and accessibility`, async ({ page }) => {
    await page.setViewportSize({ width, height: 1000 }); await login(page, 'auditor'); await page.goto('/dashboard/audit-log');
    await expect(page.getByRole('heading', { name: 'Audit Trail', exact: true })).toBeVisible();
    if (width < 768) {
      await page.getByRole('button', { name: 'Open workspace navigation' }).click();
      await expect(page.getByRole('dialog', { name: 'Workspace navigation' })).toBeVisible();
      await page.keyboard.press('Escape'); await expect(page.getByRole('dialog', { name: 'Workspace navigation' })).not.toBeVisible();
    }
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
    mkdirSync('docs/verification/screenshots', { recursive: true });
    await page.screenshot({ path: `docs/verification/screenshots/audit-${width}.png`, fullPage: true });
    await audit(page, `audit-${width}`);
  });
}

test('expired access is renewed in the browser and logout revokes copied credentials', async ({ page }) => {
  await login(page, 'staff');
  const before = await page.context().cookies();
  const access = before.find(cookie => cookie.name === 'session_user')!; const claims = verifyAccessToken(access.value)!;
  const oldRefresh = before.find(cookie => cookie.name === 'session_refresh')!.value;
  await page.context().addCookies([{ ...access, value: createSessionToken(claims.sub, claims.sid, Date.now() - 16 * 60000) }]);
  await page.goto('/dashboard/inventory'); await expect(page.getByRole('heading', { name: 'Inventory Overview' })).toBeVisible();
  const renewed = await page.context().cookies();
  expect(renewed.find(cookie => cookie.name === 'session_refresh')!.value).not.toBe(oldRefresh);
  const copied = renewed.map(cookie => `${cookie.name}=${cookie.value}`).join('; ');
  await page.locator('aside form button[type=submit]').first().click(); await expect(page).toHaveURL(/\/$/);
  expect((await page.request.get('/api/inventory', { headers: { cookie: copied } })).status()).toBe(401);
});

test('new request form has labeled controls and passes automated accessibility checks', async ({ page }) => {
  await login(page, 'staff'); await page.goto('/dashboard/requests/new');
  await expect(page.getByRole('heading', { name: 'New Restocking Request' })).toBeVisible();
  await audit(page, 'new-request');
  await capture(page, 'new-request');
});

test('shipment scanner receives once and reports a duplicate without false success', async ({ page }) => {
  await login(page, 'staff'); await page.goto('/dashboard/tracking');
  const req = await db.request.findFirstOrThrow({ where: { item: { sku: 'SWT-CISCO-10' }, status: 'APPROVED' }, include: { item: true } });
  await page.getByRole('button', { name: 'Step 4', exact: true }).click();
  await page.getByLabel('Shipment barcode or tracking ID').fill(req.id);
  await page.getByRole('button', { name: 'Scan Arrival', exact: true }).click();
  await expect.poll(async () => (await db.request.findUniqueOrThrow({ where: { id: req.id } })).shippingStatus).toBe('DELIVERED');
  expect((await db.inventoryItem.findUniqueOrThrow({ where: { id: req.itemId } })).stock).toBe(req.item.stock + req.quantity);
  await page.getByLabel('Shipment barcode or tracking ID').fill(req.id);
  await page.getByRole('button', { name: 'Scan Arrival', exact: true }).click();
  await expect(page.getByText('Shipment already delivered.', { exact: true })).toBeVisible();
  expect((await db.inventoryItem.findUniqueOrThrow({ where: { id: req.itemId } })).stock).toBe(req.item.stock + req.quantity);
  await capture(page, 'tracking-scan-feedback');
});

test('mobile requester can reach and operate the new request form', async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 900 }); await login(page, 'staff'); await page.goto('/dashboard/requests');
  const create = page.getByRole('link', { name: 'New Request', exact: true }); await expect(create).toBeInViewport(); await create.click();
  await page.getByLabel('Item Name', { exact: true }).fill('SFT-GLV-12'); await page.getByRole('option').filter({ hasText: 'SFT-GLV-12' }).click();
  await page.getByLabel('Quantity Needed').fill('2'); await page.getByLabel('Justification', { exact: true }).fill('Mobile acceptance workflow request');
  await page.getByRole('button', { name: 'Submit Request', exact: true }).click(); await expect(page).toHaveURL(/\/dashboard\/requests$/);
  expect(await db.request.count({ where: { justification: 'Mobile acceptance workflow request' } })).toBe(1);
});

test('an administrator edits an item and a stock change needs a reason', async ({ page }) => {
  await login(page, 'admin'); await page.goto('/dashboard/inventory');
  await page.getByLabel('Search inventory').fill('KEY-MECH-06'); await page.getByRole('link', { name: /^Edit Ergonomic Mechanical Keyboard/ }).click();
  await expect(page.getByRole('heading', { name: 'Edit inventory item' })).toBeVisible();
  await page.getByLabel('Stock on hand').fill('74'); await page.getByLabel('Reason for the stock adjustment').fill('One unit damaged');
  await audit(page, 'edit-item');
  await page.getByRole('button', { name: 'Save changes' }).click(); await expect(page).toHaveURL(/\/dashboard\/inventory$/);
  expect((await db.inventoryItem.findFirstOrThrow({ where: { sku: 'KEY-MECH-06' } })).stock).toBe(74);
});

test('a failed action shows its real reason in the production build', async ({ page }) => {
  await login(page, 'staff'); await page.goto('/dashboard/inventory/new');
  await page.getByLabel('Item name').fill('Duplicate'); await page.getByLabel('SKU', { exact: true }).fill('KEY-MECH-06');
  await page.getByLabel('Category').fill('Hardware'); await page.getByLabel('Warehouse').fill('Digos City Central HQ');
  await page.getByRole('button', { name: 'Add item', exact: true }).click();
  await expect(page.getByRole('alert').filter({ hasText: 'already in use' })).toBeVisible();
});

test('the manager sees the true cost and the request page shows its full history', async ({ page }) => {
  const request = await db.request.findFirstOrThrow({ where: { item: { sku: 'SRV-RACK-09' }, status: 'PENDING' } });
  await login(page, 'manager'); await page.goto('/dashboard/approvals');
  await page.getByPlaceholder('Search queue...').fill('Server Rack'); await page.getByRole('button').filter({ hasText: '42U Enterprise Server Rack' }).click();
  await expect(page.getByText('₱430,000', { exact: true })).toBeVisible(); // 5 x 86,000
  await page.getByRole('button', { name: 'Reject', exact: true }).click(); await expect(page.getByRole('alert').filter({ hasText: 'Enter a rejection reason' })).toBeVisible();
  await audit(page, 'approvals'); await capture(page, 'approvals');
  await page.goto(`/dashboard/requests/${request.id}`); await expect(page.getByRole('region', { name: 'Request history' })).toContainText('Initiated restocking request');
});

test('an invitation failure returns the administrator to a readable page', async ({ page }) => {
  await login(page, 'admin'); await page.goto('/dashboard/team');
  await page.getByLabel('Email address').fill('new.person@example.test'); await page.getByRole('button', { name: 'Send invitation' }).click();
  await expect(page.getByRole('alert').filter({ hasText: 'Email delivery has not been set up' })).toBeVisible();
});

for (const path of ['/dashboard', '/dashboard/inventory', '/dashboard/requests', '/dashboard/tracking', '/dashboard/team', '/dashboard/settings']) {
  for (const scheme of ['light', 'dark'] as const) {
    test(`accessibility ${scheme}: ${path}`, async ({ page }) => {
      await page.emulateMedia({ colorScheme: scheme, reducedMotion: 'reduce' }); await login(page, 'admin'); await page.goto(path);
      await page.waitForLoadState('networkidle'); await audit(page, `${path.split('/').pop()}-${scheme}`);
    });
  }
}

test('no page overflows sideways on a phone', async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 800 }); await login(page, 'manager');
  for (const path of ['/dashboard', '/dashboard/inventory', '/dashboard/requests', '/dashboard/approvals', '/dashboard/tracking', '/dashboard/settings']) {
    await page.goto(path); expect(await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth), path).toBeLessThanOrEqual(0);
  }
});

test('every in-app link click changes the page, even straight after loading', async ({ page }) => {
  test.setTimeout(120000); await login(page, 'staff');
  for (let round = 0; round < 12; round++) {
    await page.goto('/dashboard/requests'); await page.getByRole('link', { name: 'New Request', exact: true }).click();
    await expect(page.getByRole('heading', { name: 'New Restocking Request' }), `round ${round}`).toBeVisible({ timeout: 4000 });
    for (const [link, heading] of [['Inventory', 'Inventory Overview'], ['Audit Log', 'Audit Trail'], ['Dashboard', 'Dashboard']]) {
      await page.getByRole('navigation').getByRole('link', { name: link, exact: true }).first().click();
      await expect(page.getByRole('heading', { name: heading, exact: true }), `${link}, round ${round}`).toBeVisible({ timeout: 4000 });
    }
  }
});

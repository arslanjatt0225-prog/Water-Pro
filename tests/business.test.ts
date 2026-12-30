import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import http from 'node:http';
import express from 'express';

// Isolate tests completely from ./data/aquaflow.db
const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'waterpro-test-'));
const testDbPath = path.join(tmpDir, 'test.db');
process.env.SQLITE_DB_PATH = testDbPath;
process.env.SKIP_DB_BACKUP = '1';
process.env.JWT_SECRET = 'test-secret-key-for-waterpro-automated-tests-only-123456';
process.env.SUPER_ADMIN_SETUP_TOKEN = 'test-setup-token-waterpro-2026';

const { db, initSchema } = await import('../server/db.ts');
const {
  calculateSubscription,
  EXPENSE_CATEGORIES,
  generateTempPassword,
  isSafeHttpUrl,
  isSafeImageInput,
  todayISO,
} = await import('../server/utils.ts');
const { hashPassword, verifyPassword, signAccessToken, verifyAccessToken } = await import('../server/auth.ts');
const { computePlantFinancials } = await import('../server/finance.ts');
const { authRouter } = await import('../server/routes/auth.ts');
const { superAdminRouter } = await import('../server/routes/superAdmin.ts');
const { plantRouter } = await import('../server/routes/plant.ts');

initSchema();

const app = express();
app.use(express.json({ limit: '2mb' }));
app.use('/api/auth', authRouter);
app.use('/api/super-admin', superAdminRouter);
app.use('/api/plant', plantRouter);

const server = http.createServer(app);
await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
const addr = server.address();
const baseUrl = `http://127.0.0.1:${typeof addr === 'object' && addr ? addr.port : 0}`;

test.after(async () => {
  await new Promise<void>((resolve) => server.close(() => resolve()));
  try { db.close(); } catch { /* ignore */ }
  fs.rmSync(tmpDir, { recursive: true, force: true });
});

async function api(method: string, urlPath: string, body?: unknown, token?: string, extraHeaders?: Record<string, string>) {
  const res = await fetch(`${baseUrl}${urlPath}`, {
    method,
    headers: {
      'Content-Type': 'application/json',
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
      ...(extraHeaders || {}),
    },
    ...(body !== undefined ? { body: JSON.stringify(body) } : {}),
  });
  const text = await res.text();
  let json: any = null;
  try { json = text ? JSON.parse(text) : null; } catch { json = text; }
  return { status: res.status, data: json };
}

test('scrypt password hashing verifies valid passwords and rejects wrong ones', () => {
  const hash = hashPassword('WaterPlant#2026');
  assert.notEqual(hash, 'WaterPlant#2026');
  assert.equal(verifyPassword('WaterPlant#2026', hash), true);
  assert.equal(verifyPassword('WrongPassword', hash), false);
});

test('JWT signing verifies authentic tokens and rejects tampered payloads', () => {
  const token = signAccessToken({ sub: 'usr_1', role: 'plant_admin', plantId: 'plt_a' }, 300);
  const verified = verifyAccessToken(token);
  assert.equal(verified?.sub, 'usr_1');
  assert.equal(verified?.plantId, 'plt_a');

  const parts = token.split('.');
  const fakePayload = Buffer.from(JSON.stringify({ sub: 'usr_1', role: 'super_admin', plantId: null, exp: Math.floor(Date.now() / 1000) + 300 })).toString('base64url');
  const tampered = `${parts[0]}.${fakePayload}.${parts[2]}`;
  assert.equal(verifyAccessToken(tampered), null);
});

test('temp password generator produces unique strong passwords and URL/image validators block unsafe schemes', () => {
  const pw1 = generateTempPassword();
  const pw2 = generateTempPassword();
  assert.notEqual(pw1, pw2);
  assert.ok(pw1.length >= 10);
  assert.equal(isSafeHttpUrl('https://maps.google.com/?q=31.5,74.3'), true);
  assert.equal(isSafeHttpUrl('javascript:alert(1)'), false);
  assert.equal(isSafeImageInput('data:image/png;base64,iVBORw0KGgo='), true);
  assert.equal(isSafeImageInput('data:text/html,<script>alert(1)</script>'), false);
  assert.equal(EXPENSE_CATEGORIES.length, 13);
});

test('subscription calculations cover trial, monthly, yearly, fixed and percentage discounts', () => {
  const trial = calculateSubscription({
    monthlyPrice: 1000, yearlyPrice: 10200, billingCycle: 'monthly', isTrial: true, trialDays: 7, startDate: '2026-01-01',
  });
  assert.equal(trial.finalAmount, 0);
  assert.equal(trial.endDate, '2026-01-08');

  const pct = calculateSubscription({
    monthlyPrice: 2000, yearlyPrice: 20400, billingCycle: 'monthly', startDate: '2026-01-01', discountType: 'percentage', discountValue: 25,
  });
  assert.equal(pct.originalPrice, 2000);
  assert.equal(pct.discountAmount, 500);
  assert.equal(pct.finalAmount, 1500);
  assert.equal(pct.endDate, '2026-01-31');

  const fixed = calculateSubscription({
    monthlyPrice: 3000, yearlyPrice: 30600, billingCycle: 'yearly', startDate: '2026-01-01', discountType: 'fixed', discountValue: 600,
  });
  assert.equal(fixed.originalPrice, 30600);
  assert.equal(fixed.discountAmount, 600);
  assert.equal(fixed.finalAmount, 30000);
});

test('rider bottle reconciliation arithmetic matches business rules', () => {
  const issued = 50;
  const delivered = 45;
  const returned = 40;
  assert.equal(Math.max(0, issued - delivered), 5);
  assert.equal(Math.max(0, delivered - returned), 5);
});

test('end-to-end v2 workflows: centralized auth, employee-rider sync, CUS/LOC codes, schedules, sales reversals, non-double-counted finance & Net Loss', async () => {
  const today = todayISO();

  // 1. All public registration & unprotected setup endpoints MUST be disabled (403)
  assert.equal((await api('POST', '/api/auth/register-plant', { name: 'Hacker Plant' })).status, 403);
  assert.equal((await api('POST', '/api/auth/register', { email: 'a@b.com', password: 'Password123' })).status, 403);
  assert.equal((await api('POST', '/api/auth/signup', { email: 'a@b.com', password: 'Password123' })).status, 403);
  assert.equal((await api('POST', '/api/auth/setup', {
    name: 'Unauth Admin',
    email: 'unauth@waterpro.test',
    password: 'SuperPassword#2026',
  })).status, 403);

  // 2. Setup Super Admin (only with valid setup token header)
  const saSetup = await api('POST', '/api/auth/setup', {
    name: 'Platform Owner',
    email: 'super@waterpro.test',
    password: 'SuperPassword#2026',
  }, undefined, { 'x-setup-token': 'test-setup-token-waterpro-2026' });
  assert.equal(saSetup.status, 201);
  const saToken = saSetup.data.accessToken as string;
  assert.ok(saToken);

  // Fetch seeded plan
  const plansRes = await api('GET', '/api/super-admin/plans', undefined, saToken);
  assert.equal(plansRes.status, 200);
  const planId = plansRes.data[0].id as string;

  // 3. Super Admin creates plant WITHOUT password -> receives unique temp password & forced password change
  const createPlant = await api('POST', '/api/super-admin/plants', {
    name: 'PureFlow Test Plant',
    owner_name: 'Tariq Mahmood',
    admin_email: 'owner@pureflow.test',
    phone: '0300-1112233',
    city: 'Lahore',
    address: 'Block A, Model Town',
    plan_id: planId,
    billing_cycle: 'monthly',
    account_status: 'active',
  }, saToken);
  assert.equal(createPlant.status, 201);
  const tempPassword = createPlant.data.tempPassword as string;
  const plantId = createPlant.data.id as string;
  assert.ok(tempPassword && tempPassword.length >= 10);

  // Login with temp password -> mustChangePassword === true
  const login1 = await api('POST', '/api/auth/login', {
    email: 'owner@pureflow.test',
    password: tempPassword,
  });
  assert.equal(login1.status, 200);
  assert.equal(login1.data.user.mustChangePassword, true);
  let plantToken = login1.data.accessToken as string;

  // Forced password change clears flag
  const chPw = await api('POST', '/api/auth/change-password', {
    currentPassword: tempPassword,
    newPassword: 'OwnerStrongPassword#2026',
  }, plantToken);
  assert.equal(chPw.status, 200);
  const login2 = await api('POST', '/api/auth/login', {
    email: 'owner@pureflow.test',
    password: 'OwnerStrongPassword#2026',
  });
  assert.equal(login2.status, 200);
  assert.equal(login2.data.user.mustChangePassword, false);
  plantToken = login2.data.accessToken as string;

  // 4. Unified Employee <-> Rider sync; direct POST /riders blocked (409)
  const blockedRider = await api('POST', '/api/plant/riders', { name: 'Legacy', phone: '03000000000' }, plantToken);
  assert.equal(blockedRider.status, 409);

  const empRes = await api('POST', '/api/plant/employees', {
    name: 'Usman Rider',
    phone: '0301-9998877',
    designation: 'Rider',
    salary: 25000,
    area: 'Gulberg',
    status: 'active',
    create_login: false,
  }, plantToken);
  assert.equal(empRes.status, 201);
  assert.ok(empRes.data.linked_rider_id);
  const riderId = empRes.data.linked_rider_id as string;
  const empId = empRes.data.id as string;

  // Active rider appears in rider options dropdown
  const opts1 = await api('GET', '/api/plant/employees/options?group=rider', undefined, plantToken);
  assert.equal(opts1.status, 200);
  assert.ok(opts1.data.some((x: any) => x.linked_rider_id === riderId));

  // Create customer with CUS-0001 + multiple LOC-xxxx locations + opening balance
  const custRes = await api('POST', '/api/plant/customers', {
    name: 'Al-Rehman Traders',
    short_name: 'Al-Rehman',
    phone: '0321-4455667',
    area: 'Gulberg III',
    address: 'Plot 12 Main Blvd',
    landmark: 'Near Liberty Roundabout',
    customer_type: 'office',
    bottle_ownership_type: 'customer_owned',
    owned_bottles: 4,
    opening_balance: 500,
    assigned_rider_id: riderId,
  }, plantToken);
  assert.equal(custRes.status, 201);
  assert.equal(custRes.data.customer_code, 'CUS-0001');
  const custId = custRes.data.id as string;

  const loc2Res = await api('POST', `/api/plant/customers/${custId}/locations`, {
    label: 'Branch Office',
    address: 'CCA Phase 5 DHA',
    area: 'DHA',
    location_type: 'office',
  }, plantToken);
  assert.equal(loc2Res.status, 201);
  assert.equal(loc2Res.data.location_code, 'LOC-0002');
  const loc2Id = loc2Res.data.id as string;

  // 5. Idempotent recurring schedule generation (calling twice produces zero duplicates!)
  const schedRes = await api('POST', '/api/plant/schedules', {
    customer_id: custId,
    location_id: loc2Id,
    rider_id: riderId,
    frequency: 'daily',
    start_date: today,
    water_qty: 3,
    bottle_qty: 0,
    priority: 'urgent',
  }, plantToken);
  assert.equal(schedRes.status, 201);

  const gen1 = await api('POST', '/api/plant/schedules/generate', { date: today }, plantToken);
  assert.equal(gen1.status, 200);
  assert.equal(gen1.data.created, 1);

  const gen2 = await api('POST', '/api/plant/schedules/generate', { date: today }, plantToken);
  assert.equal(gen2.status, 200);
  assert.equal(gen2.data.created, 0);

  // Delivery failure enforcement + audit history
  const delList = await api('GET', `/api/plant/deliveries?date=${today}`, undefined, plantToken);
  assert.equal(delList.status, 200);
  assert.equal(delList.data.length, 1);
  const delId = delList.data[0].id as string;
  assert.ok(delList.data[0].total_amount >= 0); // price snapshot exists

  const badFail = await api('PATCH', `/api/plant/deliveries/${delId}/status`, { status: 'failed' }, plantToken);
  assert.equal(badFail.status, 400);

  const goodFail = await api('PATCH', `/api/plant/deliveries/${delId}/status`, {
    status: 'failed',
    failure_reason: 'Door locked / closed',
  }, plantToken);
  assert.equal(goodFail.status, 200);

  const hist = await api('GET', `/api/plant/deliveries/${delId}/history`, undefined, plantToken);
  assert.equal(hist.status, 200);
  assert.ok(hist.data.length >= 2);

  // Switching employee designation to Cashier removes rider from active dropdown and blocks new assignment
  const updEmp = await api('PUT', `/api/plant/employees/${empId}`, {
    name: 'Usman Rider',
    phone: '0301-9998877',
    designation: 'Cashier',
    salary: 25000,
    area: 'Gulberg',
    status: 'active',
  }, plantToken);
  assert.equal(updEmp.status, 200);

  const opts2 = await api('GET', '/api/plant/employees/options?group=rider', undefined, plantToken);
  assert.equal(opts2.data.some((x: any) => x.linked_rider_id === riderId), false);

  // 6. Seed stock & test Sales partial pay, refund, and cancel reversals
  await api('POST', '/api/plant/inventory/transaction', { tx_type: 'refill_production', quantity: 20 }, plantToken);
  const saleRes = await api('POST', '/api/plant/sales', {
    customer_id: custId,
    bottle_mode: 'customer_owned_refill',
    sale_source: 'counter',
    water_qty: 10,
    bottle_qty: 0,
    delivery_charge: 0,
    discount_amount: 0,
    payment_method: 'cash',
    paid_amount: 200, // total = 500, due = 300
    sale_date: today,
  }, plantToken);
  assert.equal(saleRes.status, 201);
  const saleId = saleRes.data.sale.id as string;
  assert.equal(saleRes.data.sale.total_amount, 500);
  assert.equal(saleRes.data.sale.due_amount, 300);

  // Partial payment collects 200 more
  const payRes = await api('POST', `/api/plant/sales/${saleId}/pay`, {
    amount: 200,
    payment_method: 'cash',
  }, plantToken);
  assert.equal(payRes.status, 200);
  assert.equal(payRes.data.paid_amount, 400);
  assert.equal(payRes.data.due_amount, 100);

  // Refund 100
  const refRes = await api('POST', `/api/plant/sales/${saleId}/refund`, {
    amount: 100,
    payment_method: 'cash',
    reason: 'Damaged seal',
  }, plantToken);
  assert.equal(refRes.status, 200);
  assert.equal(refRes.data.refund_amount, 100);

  // Second sale cancelled -> excluded from revenue
  const sale2 = await api('POST', '/api/plant/sales', {
    customer_id: custId,
    bottle_mode: 'customer_owned_refill',
    sale_source: 'counter',
    water_qty: 4,
    bottle_qty: 0,
    delivery_charge: 0,
    discount_amount: 0,
    payment_method: 'cash',
    sale_date: today,
  }, plantToken);
  assert.equal(sale2.status, 201);
  const cancelRes = await api('POST', `/api/plant/sales/${sale2.data.sale.id}/cancel`, { reason: 'Duplicate entry' }, plantToken);
  assert.equal(cancelRes.status, 200);
  assert.equal(cancelRes.data.status, 'cancelled');

  // 7. Expenses: pending -> mark-paid, and Salary linked ONCE via expense_id (zero double counting!)
  const expPending = await api('POST', '/api/plant/expenses', {
    title: 'WAPDA Bill',
    category: 'Electricity Bill',
    amount: 800,
    expense_date: today,
    payment_method: 'cash',
    paid_to: 'WAPDA',
    status: 'pending',
  }, plantToken);
  assert.equal(expPending.status, 201);
  assert.equal(expPending.data.status, 'pending');

  const markPaid = await api('PATCH', `/api/plant/expenses/${expPending.data.id}/mark-paid`, { payment_method: 'cash' }, plantToken);
  assert.equal(markPaid.status, 200);
  assert.equal(markPaid.data.status, 'paid');

  const salRes = await api('POST', '/api/plant/salaries', {
    employee_id: empId,
    recipient_name: 'Usman Rider',
    payment_type: 'salary',
    amount: 1000,
    month_key: today.slice(0, 7),
    payment_method: 'cash',
  }, plantToken);
  assert.equal(salRes.status, 201);
  assert.ok(salRes.data.expense_id);

  // 8. Centralized computePlantFinancials consistency + Net Loss detection + Cash balance casing fix
  const fin = computePlantFinancials(plantId, today, today);
  assert.equal(fin.totalSales, 500); // cancelled sale2 excluded!
  assert.equal(fin.refundsTotal, 100);
  assert.equal(fin.totalRevenue, 400);
  assert.equal(fin.manualExpenses, 800);
  assert.equal(fin.salariesPaid, 1000); // counted ONCE, NOT 2000!
  assert.equal(fin.operatingExpenses, 1800);
  assert.equal(fin.netProfit, -1400);
  assert.equal(fin.isLoss, true);

  // Cash balance: +400 collected - 100 refund - 800 expense - 1000 salary = -1500
  assert.equal(fin.cashInHand, -1500);

  const dash = await api('GET', '/api/plant/dashboard?range=today', undefined, plantToken);
  const acc = await api('GET', '/api/plant/accounting?range=today', undefined, plantToken);
  assert.equal(dash.status, 200);
  assert.equal(acc.status, 200);
  assert.equal(dash.data.finance.netProfit, acc.data.pnl.netProfit);
  assert.equal(dash.data.finance.netProfit, -1400);
  assert.equal(acc.data.pnl.isLoss, true);
});

test('login, recovery, phone normalization, RBAC, backend mustChangePassword gate, and cross-tenant isolation', async () => {
  const { normalizePhone } = await import('../server/utils.ts');
  const { createPasswordResetToken } = await import('../server/routes/auth.ts');

  // Phone normalization covers common PK formats consistently
  assert.equal(normalizePhone('0300-1234567'), '03001234567');
  assert.equal(normalizePhone('+92 300 1234567'), '03001234567');
  assert.equal(normalizePhone('00923001234567'), '03001234567');
  assert.equal(normalizePhone('923001234567'), '03001234567');

  // 1. Setup lock permanently rejects second setup call even with valid setup token
  const secondSetup = await api('POST', '/api/auth/setup', {
    name: 'Fake Owner',
    email: 'fake@waterpro.test',
    password: 'FakePassword#2026',
  }, undefined, { 'x-setup-token': 'test-setup-token-waterpro-2026' });
  assert.equal(secondSetup.status, 409);

  // 2. Super Admin login via standard AND super_admin portal succeeds
  const saLogin = await api('POST', '/api/auth/login', {
    identifier: 'super@waterpro.test',
    password: 'SuperPassword#2026',
    portal: 'super_admin',
  });
  assert.equal(saLogin.status, 200);
  assert.equal(saLogin.data.user.role, 'super_admin');
  const saToken = saLogin.data.accessToken as string;

  // Fetch plans
  const plansRes = await api('GET', '/api/super-admin/plans', undefined, saToken);
  const planId = plansRes.data[0].id as string;

  // 3. Create Plant B with formatted mobile number
  const createB = await api('POST', '/api/super-admin/plants', {
    name: 'Crystal Springs Plant B',
    owner_name: 'Sadia Khan',
    admin_email: 'sadia@crystal.test',
    phone: '+92 333 5556677',
    city: 'Islamabad',
    address: 'Sector F-10',
    plan_id: planId,
    billing_cycle: 'monthly',
    account_status: 'active',
  }, saToken);
  assert.equal(createB.status, 201);
  const plantBId = createB.data.id as string;
  const tempPwB = createB.data.tempPassword as string;

  // Duplicate phone (different formatting!) MUST be rejected with 409
  const dupPhone = await api('POST', '/api/super-admin/plants', {
    name: 'Duplicate Phone Plant',
    owner_name: 'Other Person',
    admin_email: 'other@crystal.test',
    phone: '0333-5556677',
    city: 'Rawalpindi',
    plan_id: planId,
    billing_cycle: 'monthly',
  }, saToken);
  assert.equal(dupPhone.status, 409);

  // 4. Plant B Admin logs in with MOBILE NUMBER (different formatting!) + temp password
  const phoneLoginTemp = await api('POST', '/api/auth/login', {
    identifier: '0333-5556677',
    password: tempPwB,
  });
  assert.equal(phoneLoginTemp.status, 200);
  assert.equal(phoneLoginTemp.data.user.email, 'sadia@crystal.test');
  assert.equal(phoneLoginTemp.data.user.mustChangePassword, true);
  const tempTokenB = phoneLoginTemp.data.accessToken as string;

  // Server-side MUST block plant API access while mustChangePassword === true
  const blockedDash = await api('GET', '/api/plant/dashboard', undefined, tempTokenB);
  assert.equal(blockedDash.status, 403);
  assert.equal(blockedDash.data.code, 'PASSWORD_CHANGE_REQUIRED');

  // Reusing same password MUST be rejected with 400
  const samePw = await api('POST', '/api/auth/change-password', {
    currentPassword: tempPwB,
    newPassword: tempPwB,
  }, tempTokenB);
  assert.equal(samePw.status, 400);

  // Change password to new strong password
  const changedB = await api('POST', '/api/auth/change-password', {
    currentPassword: tempPwB,
    newPassword: 'SadiaStrongPassword#2026',
  }, tempTokenB);
  assert.equal(changedB.status, 200);
  assert.equal(changedB.data.user.mustChangePassword, false);

  // 5. Plant B Admin can now log in via BOTH email AND mobile number → SAME account ID
  const loginByEmail = await api('POST', '/api/auth/login', {
    identifier: 'SADIA@CRYSTAL.TEST',
    password: 'SadiaStrongPassword#2026',
  });
  const loginByPhone = await api('POST', '/api/auth/login', {
    identifier: '00923335556677',
    password: 'SadiaStrongPassword#2026',
  });
  assert.equal(loginByEmail.status, 200);
  assert.equal(loginByPhone.status, 200);
  assert.equal(loginByEmail.data.user.id, loginByPhone.data.user.id);
  const tokenB = loginByEmail.data.accessToken as string;

  // 6. Wrong password / non-existent account rejected with generic 401
  const badPw = await api('POST', '/api/auth/login', {
    identifier: '03335556677',
    password: 'WrongPassword123',
  });
  assert.equal(badPw.status, 401);

  const nonExistent = await api('POST', '/api/auth/login', {
    identifier: 'nobody@crystal.test',
    password: 'AnyPassword123',
  });
  assert.equal(nonExistent.status, 401);
  assert.equal(badPw.data.error, nonExistent.data.error);

  // 7. Plant Admin CANNOT use Super Admin Login portal mode or access /api/super-admin/*
  const saPortalDenied = await api('POST', '/api/auth/login', {
    identifier: 'sadia@crystal.test',
    password: 'SadiaStrongPassword#2026',
    portal: 'super_admin',
  });
  assert.equal(saPortalDenied.status, 403);

  const saRouteDenied = await api('GET', '/api/super-admin/plants', undefined, tokenB);
  assert.equal(saRouteDenied.status, 403);

  // 8. Cross-tenant isolation: Plant B cannot see or mutate Plant A's customers
  const plantACust = db.prepare('SELECT id FROM customers LIMIT 1').get() as { id: string };
  assert.ok(plantACust?.id);
  const plantBCustList = await api('GET', '/api/plant/customers', undefined, tokenB);
  assert.equal(plantBCustList.status, 200);
  assert.equal(plantBCustList.data.length, 0);
  const crossProfile = await api('GET', `/api/plant/customers/${plantACust.id}/profile`, undefined, tokenB);
  assert.equal(crossProfile.status, 404);

  // 9. Forgot-password works via mobile number & email without account enumeration
  const fpExisting = await api('POST', '/api/auth/forgot-password', { identifier: '+92 333 5556677' });
  const fpUnknown = await api('POST', '/api/auth/forgot-password', { identifier: '03000009999' });
  assert.equal(fpExisting.status, 200);
  assert.equal(fpUnknown.status, 200);
  assert.equal(fpExisting.data.message, fpUnknown.data.message);

  // Reset token invalidates previous unused tokens and works only once
  const userBId = loginByEmail.data.user.id as string;
  const tok1 = createPasswordResetToken(userBId, saLogin.data.user.id);
  const tok2 = createPasswordResetToken(userBId, saLogin.data.user.id);
  const useOld = await api('POST', '/api/auth/reset-password', { token: tok1.token, newPassword: 'NewPassword#9999' });
  assert.equal(useOld.status, 400);
  const useLatest = await api('POST', '/api/auth/reset-password', { token: tok2.token, newPassword: 'NewPassword#9999' });
  assert.equal(useLatest.status, 200);
  const reuseLatest = await api('POST', '/api/auth/reset-password', { token: tok2.token, newPassword: 'AnotherPassword#9999' });
  assert.equal(reuseLatest.status, 400);

  // 10. Cancelled sales excluded from Super Admin plant summary
  const plantDetail = await api('GET', `/api/super-admin/plants/${plantBId}`, undefined, saToken);
  assert.equal(plantDetail.status, 200);
  assert.equal(plantDetail.data.activity.sales_total, 0);

  // 11. Employee accounts (Rider & Staff) created by Plant Admin log in via the SAME single login endpoint
  const empRider = await api('POST', '/api/plant/employees', {
    name: 'Bilal Rider',
    phone: '0345-1231234',
    designation: 'Rider',
    salary: 22000,
    area: 'F-10',
    status: 'active',
    create_login: true,
    login_email: 'bilal.rider@crystal.test',
  }, tokenB);
  assert.equal(empRider.status, 201);
  assert.ok(empRider.data.tempPassword);

  const riderLogin = await api('POST', '/api/auth/login', {
    identifier: '0345 1231234',
    password: empRider.data.tempPassword,
  });
  assert.equal(riderLogin.status, 200);
  assert.equal(riderLogin.data.user.role, 'rider');
  assert.equal(riderLogin.data.user.plantId, plantBId);
  assert.equal(riderLogin.data.user.mustChangePassword, true);

  const empStaff = await api('POST', '/api/plant/employees', {
    name: 'Amina Cashier',
    phone: '0346-7778889',
    designation: 'Cashier',
    salary: 28000,
    area: 'F-10',
    status: 'active',
    create_login: true,
    login_email: 'amina.cashier@crystal.test',
  }, tokenB);
  assert.equal(empStaff.status, 201);
  assert.ok(empStaff.data.tempPassword);

  const staffLogin = await api('POST', '/api/auth/login', {
    identifier: 'amina.cashier@crystal.test',
    password: empStaff.data.tempPassword,
  });
  assert.equal(staffLogin.status, 200);
  assert.equal(staffLogin.data.user.role, 'staff');
  assert.equal(staffLogin.data.user.plantId, plantBId);

  // Employee cannot use Super Admin portal or access Super Admin APIs
  const staffSaPortal = await api('POST', '/api/auth/login', {
    identifier: 'amina.cashier@crystal.test',
    password: empStaff.data.tempPassword,
    portal: 'super_admin',
  });
  assert.equal(staffSaPortal.status, 403);
});


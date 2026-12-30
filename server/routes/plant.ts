import { Router } from 'express';
import { z } from 'zod';
import { db, newId, withTransaction } from '../db.ts';
import {
  ALL_PERMISSIONS,
  authenticate,
  DEFAULT_ROLE_PERMISSIONS,
  hashPassword,
  requirePermission,
  requirePlantAccess,
} from '../auth.ts';
import {
  addDaysISO,
  createNotification,
  ensureLinkedRiderForEmployee,
  EXPENSE_CATEGORIES,
  EMPLOYEE_DESIGNATIONS,
  findUserByPhone,
  generateTempPassword,
  getIntegrationStatus,
  isSafeHttpUrl,
  isSafeImageInput,
  logAudit,
  nextCustomerCode,
  nextInvoiceNo,
  nextLocationCode,
  nextOrderNo,
  normalizeEmail,
  normalizePhone,
  recordLedgerEntry,
  resolveDateRange,
  RIDER_DESIGNATIONS,
  todayISO,
} from '../utils.ts';
import { computePlantFinancials } from '../finance.ts';
import { createPasswordResetToken } from './auth.ts';

export const plantRouter = Router();

plantRouter.use(authenticate, requirePlantAccess);

// ─────────────────────────────────────────────────────────────────────────────
// DASHBOARD
// ─────────────────────────────────────────────────────────────────────────────
plantRouter.get('/dashboard', requirePermission('view_dashboard'), (req, res) => {
  const pid = req.plantId!;
  const today = todayISO();
  const rangeParam = String(req.query.range || 'this_month');
  const { start: rangeStart, end: rangeEnd } = resolveDateRange(rangeParam);
  const monthStart = `${today.slice(0, 7)}-01`;
  const finToday = computePlantFinancials(pid, today, today);
  const finMonth = computePlantFinancials(pid, monthStart, today);
  const finRange = computePlantFinancials(pid, rangeStart, rangeEnd);

  const todaySales = db.prepare(`
    SELECT COALESCE(SUM(total_amount), 0) as total, COALESCE(SUM(water_amount), 0) as water, COALESCE(SUM(bottle_amount), 0) as bottles, COUNT(*) as orders
    FROM sales WHERE plant_id = ? AND sale_date = ? AND status != 'cancelled'
  `).get(pid, today) as { total: number; water: number; bottles: number; orders: number };

  // Range-filtered order & water production KPIs (excludes cancelled sales from completed!)
  const rangeSales = db.prepare(`
    SELECT COUNT(*) as orders, COALESCE(SUM(water_qty), 0) as water_qty, COALESCE(SUM(total_amount), 0) as total
    FROM sales WHERE plant_id = ? AND sale_date BETWEEN ? AND ? AND status != 'cancelled'
  `).get(pid, rangeStart, rangeEnd) as { orders: number; water_qty: number; total: number };

  const rangeDeliveries = db.prepare(`
    SELECT
      COUNT(*) as total,
      SUM(CASE WHEN status IN ('delivered', 'partially_delivered') THEN 1 ELSE 0 END) as completed,
      SUM(CASE WHEN status IN ('pending', 'assigned', 'out_for_delivery') THEN 1 ELSE 0 END) as pending,
      SUM(CASE WHEN status IN ('cancelled', 'failed') THEN 1 ELSE 0 END) as cancelled,
      COALESCE(SUM(delivered_water_qty), 0) as delivered_water_qty
    FROM deliveries WHERE plant_id = ? AND scheduled_date BETWEEN ? AND ?
  `).get(pid, rangeStart, rangeEnd) as {
    total: number; completed: number; pending: number; cancelled: number; delivered_water_qty: number;
  };

  const rangeFillBatch = db.prepare(`
    SELECT COALESCE(SUM(quantity), 0) as qty FROM bottle_transactions
    WHERE plant_id = ? AND tx_type = 'fill_batch' AND tx_date BETWEEN ? AND ?
  `).get(pid, rangeStart, rangeEnd) as { qty: number };

  const totalOrdersRange = Number(rangeDeliveries.total || 0) + Number(rangeSales.orders || 0);
  const completedOrdersRange = Number(rangeDeliveries.completed || 0) + Number(rangeSales.orders || 0);
  const pendingOrdersRange = Number(rangeDeliveries.pending || 0);
  const cancelledOrdersRange = Number(rangeDeliveries.cancelled || 0);
  const orderCompletionPct = totalOrdersRange > 0 ? Math.round((completedOrdersRange / totalOrdersRange) * 100) : 0;
  const waterDispatchedLiters = Math.max(Number(rangeSales.water_qty || 0), Number(rangeDeliveries.delivered_water_qty || 0), Number(rangeFillBatch.qty || 0)) * 19;

  const customerStats = db.prepare(`
    SELECT
      COUNT(*) as total,
      SUM(CASE WHEN customer_type IN ('home', 'office', 'shop') AND status = 'active' THEN 1 ELSE 0 END) as active_delivery,
      COALESCE(SUM(CASE WHEN outstanding_balance > 0 THEN outstanding_balance ELSE 0 END), 0) as receivables
    FROM customers WHERE plant_id = ?
  `).get(pid) as { total: number; active_delivery: number; receivables: number };

  // Dynamic rider count from unified Employees module
  const riderCount = db.prepare(`
    SELECT COUNT(*) as c FROM employees WHERE plant_id = ? AND designation IN ('Rider', 'Delivery Staff') AND status = 'active'
  `).get(pid) as { c: number };
  const pendingDeliveries = db.prepare(`
    SELECT COUNT(*) as c FROM deliveries WHERE plant_id = ? AND status IN ('pending', 'assigned', 'out_for_delivery')
  `).get(pid) as { c: number };

  const inv = db.prepare(`SELECT * FROM inventory WHERE plant_id = ?`).get(pid) as {
    filled_bottles: number; empty_plant_bottles: number; new_bottle_stock: number; damaged_bottles: number;
  } | undefined;

  // Last 7 days production & dispatch analytics
  const weeklyProduction: Array<{ date: string; day: string; liters: number; orders: number; sales: number }> = [];
  for (let i = 6; i >= 0; i--) {
    const d = addDaysISO(today, -i);
    const dt = new Date(`${d}T12:00:00Z`);
    const day = dt.toLocaleString('en-US', { weekday: 'short', timeZone: 'UTC' });
    const s = db.prepare(`SELECT COALESCE(SUM(water_qty), 0) as w, COALESCE(SUM(total_amount), 0) as t, COUNT(*) as c FROM sales WHERE plant_id = ? AND sale_date = ? AND status != 'cancelled'`).get(pid, d) as { w: number; t: number; c: number };
    const dl = db.prepare(`SELECT COALESCE(SUM(delivered_water_qty), 0) as w, COUNT(*) as c FROM deliveries WHERE plant_id = ? AND scheduled_date = ?`).get(pid, d) as { w: number; c: number };
    const fb = db.prepare(`SELECT COALESCE(SUM(quantity), 0) as q FROM bottle_transactions WHERE plant_id = ? AND tx_type = 'fill_batch' AND tx_date = ?`).get(pid, d) as { q: number };
    weeklyProduction.push({
      date: d,
      day,
      liters: Math.max(Number(s.w || 0), Number(dl.w || 0), Number(fb.q || 0)) * 19,
      orders: Number(s.c || 0) + Number(dl.c || 0),
      sales: Number(s.t || 0),
    });
  }

  // Last 14 days daily sales vs expenses (consistent with centralized finance rules)
  const dailySeries: Array<{ date: string; label: string; sales: number; expenses: number; profit: number }> = [];
  for (let i = 13; i >= 0; i--) {
    const d = addDaysISO(today, -i);
    const s = db.prepare(`SELECT COALESCE(SUM(total_amount - refund_amount), 0) as t FROM sales WHERE plant_id = ? AND sale_date = ? AND status != 'cancelled'`).get(pid, d) as { t: number };
    const e = db.prepare(`SELECT COALESCE(SUM(amount), 0) as t FROM expenses WHERE plant_id = ? AND expense_date = ? AND is_deleted = 0 AND status = 'paid'`).get(pid, d) as { t: number };
    const unlinkedSal = db.prepare(`SELECT COALESCE(SUM(amount), 0) as t FROM salary_payments WHERE plant_id = ? AND payment_date = ? AND (expense_id IS NULL OR expense_id = '')`).get(pid, d) as { t: number };
    const totalExp = Number(e.t) + Number(unlinkedSal.t);
    const label = d.slice(5);
    dailySeries.push({ date: d, label, sales: Number(s.t), expenses: totalExp, profit: Number(s.t) - totalExp });
  }

  // Last 6 months series
  const monthlySeries: Array<{ month: string; sales: number; expenses: number; customers: number }> = [];
  const now = new Date();
  for (let i = 5; i >= 0; i--) {
    const dt = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - i, 1));
    const key = dt.toISOString().slice(0, 7);
    const label = dt.toLocaleString('en-US', { month: 'short', timeZone: 'UTC' });
    const s = db.prepare(`SELECT COALESCE(SUM(total_amount - refund_amount), 0) as t FROM sales WHERE plant_id = ? AND substr(sale_date, 1, 7) = ? AND status != 'cancelled'`).get(pid, key) as { t: number };
    const e = db.prepare(`SELECT COALESCE(SUM(amount), 0) as t FROM expenses WHERE plant_id = ? AND substr(expense_date, 1, 7) = ? AND is_deleted = 0 AND status = 'paid'`).get(pid, key) as { t: number };
    const c = db.prepare(`SELECT COUNT(*) as t FROM customers WHERE plant_id = ? AND substr(registration_date, 1, 7) <= ?`).get(pid, key) as { t: number };
    monthlySeries.push({ month: label, sales: Number(s.t), expenses: Number(e.t), customers: Number(c.t) });
  }

  const expenseBreakdown = db.prepare(`
    SELECT category, SUM(amount) as total FROM expenses
    WHERE plant_id = ? AND expense_date >= ? AND is_deleted = 0 AND status = 'paid'
    GROUP BY category ORDER BY total DESC LIMIT 6
  `).all(pid, monthStart);

  const deliveryPerf = db.prepare(`
    SELECT status, COUNT(*) as count FROM deliveries
    WHERE plant_id = ? AND scheduled_date BETWEEN ? AND ?
    GROUP BY status
  `).all(pid, rangeStart, rangeEnd);

  const recentSales = db.prepare(`
    SELECT id, invoice_no, customer_name, channel, sale_source, water_qty, bottle_qty, total_amount, paid_amount, due_amount, payment_method, payment_status, status, sale_date
    FROM sales WHERE plant_id = ? ORDER BY created_at DESC LIMIT 6
  `).all(pid);

  const recentOrders = db.prepare(`
    SELECT d.id, d.order_no, c.name as customer_name, COALESCE(NULLIF(c.short_name, ''), c.name) as short_name, d.requested_water_qty, d.requested_bottle_qty,
           d.total_amount, d.status, d.priority, d.scheduled_date
    FROM deliveries d
    JOIN customers c ON c.id = d.customer_id
    WHERE d.plant_id = ?
    ORDER BY d.created_at DESC
    LIMIT 6
  `).all(pid);

  const plantInfo = db.prepare(`
    SELECT water_price, bottle_price, delivery_charge, low_stock_threshold, filter_reminder_days, last_filter_replaced_at
    FROM plants WHERE id = ?
  `).get(pid);

  res.json({
    range: rangeParam,
    finance: finRange,
    stats: {
      todaySales: finToday.totalSales,
      todayOrders: Number(todaySales.orders),
      todayWaterSales: Number(todaySales.water),
      todayBottleSales: Number(todaySales.bottles),
      todayExpenses: finToday.operatingExpenses,
      todayNet: finToday.netProfit,
      monthlyRevenue: finMonth.totalRevenue,
      monthlyCollected: finMonth.actualCashInflow,
      monthlyExpenses: finMonth.operatingExpenses,
      monthlyNetProfit: finMonth.netProfit,
      monthlyIsLoss: finMonth.isLoss,
      totalOrdersRange,
      completedOrdersRange,
      pendingOrdersRange,
      cancelledOrdersRange,
      orderCompletionPct,
      waterDispatchedLiters,
      totalCustomers: Number(customerStats.total),
      activeDeliveryCustomers: Number(customerStats.active_delivery || 0),
      totalRiders: Number(riderCount.c),
      pendingDeliveries: Number(pendingDeliveries.c),
      outstandingBalances: finRange.outstandingReceivables,
      outstandingPayables: finRange.outstandingPayables,
      filledBottles: Number(inv?.filled_bottles || 0),
      emptyPlantBottles: Number(inv?.empty_plant_bottles || 0),
      newBottleStock: Number(inv?.new_bottle_stock || 0),
      damagedBottles: Number(inv?.damaged_bottles || 0),
    },
    charts: {
      dailySeries,
      monthlySeries,
      weeklyProduction,
      expenseBreakdown,
      deliveryPerf,
      orderStatus: [
        { name: 'Completed', value: completedOrdersRange, color: '#16A34A' },
        { name: 'Pending', value: pendingOrdersRange, color: '#F97316' },
        { name: 'Cancelled', value: cancelledOrdersRange, color: '#EF4444' },
      ],
    },
    recentSales,
    recentOrders,
    plantInfo,
  });
});

// Dedicated User / Staff Dashboard (role-safe, uses existing SQLite tables)
plantRouter.get('/user/dashboard', requirePermission('view_dashboard'), (req, res) => {
  const pid = req.plantId!;
  const today = todayISO();

  const salesSummary = db.prepare(`
    SELECT
      COUNT(*) as total_orders,
      COALESCE(SUM(total_amount), 0) as total_amount,
      COALESCE(SUM(paid_amount), 0) as paid_amount,
      COALESCE(SUM(water_qty), 0) as water_qty,
      COALESCE(SUM(bottle_qty), 0) as bottle_qty
    FROM sales
    WHERE plant_id = ?
  `).get(pid) as { total_orders: number; total_amount: number; paid_amount: number; water_qty: number; bottle_qty: number };

  const mySalesCount = db.prepare(`
    SELECT COUNT(*) as c, COALESCE(SUM(total_amount), 0) as total
    FROM sales WHERE plant_id = ? AND created_by = ?
  `).get(pid, req.user!.id) as { c: number; total: number };

  const nextDelivery = db.prepare(`
    SELECT d.id, d.order_no, d.scheduled_date, d.requested_water_qty, d.requested_bottle_qty, d.status, c.name as customer_name
    FROM deliveries d
    JOIN customers c ON c.id = d.customer_id
    WHERE d.plant_id = ? AND d.status IN ('pending', 'assigned', 'out_for_delivery') AND d.scheduled_date >= ?
    ORDER BY d.scheduled_date ASC, d.created_at ASC
    LIMIT 1
  `).get(pid, today) as Record<string, unknown> | undefined;

  const orderHistory = db.prepare(`
    SELECT id, invoice_no as order_no, customer_name, water_qty, bottle_qty, total_amount, paid_amount, due_amount, payment_status as status, sale_date as order_date, channel
    FROM sales
    WHERE plant_id = ?
    ORDER BY created_at DESC
    LIMIT 12
  `).all(pid);

  const notifications = db.prepare(`
    SELECT id, title, message, type, is_read, created_at
    FROM notifications
    WHERE plant_id = ?
    ORDER BY created_at DESC
    LIMIT 6
  `).all(pid);

  // Honest profile completeness computed from real account attributes
  const checks = [
    Boolean(req.user!.name && req.user!.name.trim().length > 1),
    Boolean(req.user!.email && req.user!.email.includes('@')),
    Boolean(req.user!.phone && req.user!.phone.trim().length >= 5),
    Boolean(req.user!.isActive),
    Boolean(req.user!.plantId),
  ];
  const profileCompletionPct = Math.round((checks.filter(Boolean).length / checks.length) * 100);

  res.json({
    stats: {
      totalOrders: Number(salesSummary.total_orders || 0),
      myOrders: Number(mySalesCount.c || 0),
      totalSpent: Number(salesSummary.total_amount || 0),
      mySalesTotal: Number(mySalesCount.total || 0),
      totalRefills: Number(salesSummary.water_qty || 0),
      nextDelivery: nextDelivery || null,
      profileCompletionPct,
      unreadNotifications: (notifications as Array<{ is_read: number }>).filter((n) => !n.is_read).length,
    },
    orderHistory,
    notifications,
  });
});

// ─────────────────────────────────────────────────────────────────────────────
// CUSTOMERS
// ─────────────────────────────────────────────────────────────────────────────
plantRouter.get('/customers', requirePermission('manage_customers'), (req, res) => {
  const pid = req.plantId!;
  const search = String(req.query.search || '').trim();
  const type = String(req.query.type || '').trim();
  const area = String(req.query.area || '').trim();
  const status = String(req.query.status || '').trim();
  let sql = `
    SELECT c.*, r.name as rider_name,
      (SELECT COUNT(*) FROM customer_locations cl WHERE cl.customer_id = c.id AND cl.status = 'active') as locations_count,
      (SELECT COUNT(*) FROM delivery_schedules ds WHERE ds.customer_id = c.id AND ds.status = 'active') as active_schedules_count
    FROM customers c
    LEFT JOIN riders r ON r.id = c.assigned_rider_id AND r.plant_id = c.plant_id
    WHERE c.plant_id = ?
  `;
  const params: string[] = [pid];
  if (search) {
    sql += ` AND (c.name LIKE ? OR c.short_name LIKE ? OR c.phone LIKE ? OR c.whatsapp LIKE ? OR c.customer_code LIKE ? OR c.address LIKE ? OR c.area LIKE ?)`;
    const like = `%${search}%`;
    params.push(like, like, like, like, like, like, like);
  }
  if (type) {
    sql += ` AND c.customer_type = ?`;
    params.push(type);
  }
  if (area) {
    sql += ` AND c.area LIKE ?`;
    params.push(`%${area}%`);
  }
  if (status) {
    sql += ` AND c.status = ?`;
    params.push(status);
  }
  sql += ` ORDER BY c.created_at DESC`;
  res.json(db.prepare(sql).all(...params));
});

const customerSchema = z.object({
  name: z.string().trim().min(2).max(120),
  short_name: z.string().trim().max(100).optional().default(''),
  phone: z.string().trim().min(5).max(30),
  secondary_phone: z.string().trim().max(30).optional().default(''),
  whatsapp: z.string().trim().max(30).optional().default(''),
  address: z.string().trim().max(260).optional().default(''),
  area: z.string().trim().max(120).optional().default(''),
  house_no: z.string().trim().max(80).optional().default(''),
  landmark: z.string().trim().max(160).optional().default(''),
  maps_url: z.string().trim().max(400).optional().default(''),
  lat: z.number().nullable().optional(),
  lng: z.number().nullable().optional(),
  customer_type: z.enum(['home', 'office', 'shop', 'other', 'walk_in', 'refill']).default('home'),
  delivery_preference: z.string().max(60).optional().default('on_demand'),
  assigned_rider_id: z.string().nullable().optional(),
  bottle_ownership_type: z.enum(['customer_owned', 'purchase_new', 'plant_owned', 'has_plant_bottle']).optional().default('customer_owned'),
  owned_bottles: z.number().int().min(0).optional().default(0),
  plant_bottles_held: z.number().int().min(0).optional().default(0),
  bottle_deposit: z.number().min(0).optional().default(0),
  bottle_preference: z.string().max(60).optional().default('19L'),
  special_instructions: z.string().max(400).optional().default(''),
  opening_balance: z.number().min(0).optional().default(0),
  notes: z.string().max(500).optional().default(''),
  status: z.enum(['active', 'inactive']).optional().default('active'),
});

plantRouter.post('/customers', requirePermission('manage_customers'), (req, res) => {
  const parsed = customerSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid customer data' });
    return;
  }
  const d = parsed.data;
  if (!isSafeHttpUrl(d.maps_url)) {
    res.status(400).json({ error: 'Google Maps URL must start with http:// or https://' });
    return;
  }
  const pid = req.plantId!;
  if (d.assigned_rider_id) {
    const validRider = db.prepare(`SELECT id, status FROM riders WHERE id = ? AND plant_id = ?`).get(d.assigned_rider_id, pid) as { id: string; status: string } | undefined;
    if (!validRider) {
      res.status(400).json({ error: 'Selected rider does not belong to this plant.' });
      return;
    }
    if (validRider.status !== 'active') {
      res.status(400).json({ error: 'Inactive riders cannot be assigned to customers.' });
      return;
    }
  }
  const id = newId('cst');
  const now = new Date().toISOString();
  const shortName = d.short_name || d.name;

  const created = withTransaction(() => {
    const customerCode = nextCustomerCode(pid);
    db.prepare(`
      INSERT INTO customers (
        id, plant_id, customer_code, name, short_name, phone, secondary_phone, whatsapp,
        address, area, house_no, landmark, maps_url, lat, lng, customer_type,
        delivery_preference, assigned_rider_id, bottle_ownership_type, owned_bottles,
        plant_bottles_held, bottle_deposit, bottle_preference, special_instructions,
        opening_balance, outstanding_balance, notes, status, registration_date, created_at, updated_at
      )
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `).run(
      id, pid, customerCode, d.name, shortName, d.phone, d.secondary_phone, d.whatsapp,
      d.address, d.area, d.house_no, d.landmark, d.maps_url, d.lat ?? null, d.lng ?? null,
      d.customer_type, d.delivery_preference, d.assigned_rider_id || null,
      d.bottle_ownership_type, d.owned_bottles, d.plant_bottles_held, d.bottle_deposit,
      d.bottle_preference, d.special_instructions, d.opening_balance, d.opening_balance,
      d.notes, d.status, todayISO(), now, now
    );

    // Automatically create the primary Customer Location with unique LOC-xxxx code
    const locId = newId('loc');
    const locCode = nextLocationCode(pid);
    db.prepare(`
      INSERT INTO customer_locations (
        id, plant_id, customer_id, location_code, label, short_name, location_type,
        address, area, house_no, landmark, contact_person, contact_phone, maps_url,
        lat, lng, instructions, is_primary, status, created_at, updated_at
      ) VALUES (?, ?, ?, ?, 'Primary', ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1, 'active', ?, ?)
    `).run(
      locId, pid, id, locCode, shortName,
      d.customer_type === 'office' ? 'office' : d.customer_type === 'shop' ? 'shop' : 'home',
      d.address, d.area, d.house_no, d.landmark, d.name, d.phone, d.maps_url,
      d.lat ?? null, d.lng ?? null, d.special_instructions, now, now
    );

    if (d.opening_balance > 0) {
      recordLedgerEntry({
        plantId: pid,
        entryDate: todayISO(),
        account: 'receivable',
        debit: d.opening_balance,
        credit: 0,
        description: `Opening balance — ${d.name} (${customerCode})`,
        refType: 'opening_balance',
        refId: id,
      });
    }

    return { customerCode, locId, locCode };
  });

  logAudit({ plantId: pid, actor: req.user!, action: 'customer.created', entityType: 'customer', entityId: id, details: { name: d.name, code: created.customerCode }, ip: req.ip });
  createNotification({ plantId: pid, title: 'New Customer Registered', message: `${d.name} (${created.customerCode}) added.`, type: 'info' });
  res.status(201).json(db.prepare('SELECT * FROM customers WHERE id = ? AND plant_id = ?').get(id, pid));
});

plantRouter.put('/customers/:id', requirePermission('manage_customers'), (req, res) => {
  const parsed = customerSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid customer data' });
    return;
  }
  const d = parsed.data;
  if (!isSafeHttpUrl(d.maps_url)) {
    res.status(400).json({ error: 'Google Maps URL must start with http:// or https://' });
    return;
  }
  const pid = req.plantId!;
  if (d.assigned_rider_id) {
    const validRider = db.prepare(`SELECT id, status FROM riders WHERE id = ? AND plant_id = ?`).get(d.assigned_rider_id, pid) as { id: string; status: string } | undefined;
    if (!validRider) {
      res.status(400).json({ error: 'Selected rider not found.' });
      return;
    }
    if (validRider.status !== 'active') {
      res.status(400).json({ error: 'Inactive riders cannot be assigned.' });
      return;
    }
  }
  const now = new Date().toISOString();
  const info = db.prepare(`
    UPDATE customers SET
      name = ?, short_name = ?, phone = ?, secondary_phone = ?, whatsapp = ?,
      address = ?, area = ?, house_no = ?, landmark = ?, maps_url = ?, lat = ?, lng = ?,
      customer_type = ?, delivery_preference = ?, assigned_rider_id = ?,
      bottle_ownership_type = ?, owned_bottles = ?, plant_bottles_held = ?, bottle_deposit = ?,
      bottle_preference = ?, special_instructions = ?, notes = ?, status = ?, updated_at = ?
    WHERE id = ? AND plant_id = ?
  `).run(
    d.name, d.short_name || d.name, d.phone, d.secondary_phone, d.whatsapp,
    d.address, d.area, d.house_no, d.landmark, d.maps_url, d.lat ?? null, d.lng ?? null,
    d.customer_type, d.delivery_preference, d.assigned_rider_id || null,
    d.bottle_ownership_type, d.owned_bottles, d.plant_bottles_held, d.bottle_deposit,
    d.bottle_preference, d.special_instructions, d.notes, d.status, now, req.params.id, pid
  );
  if (info.changes === 0) {
    res.status(404).json({ error: 'Customer not found' });
    return;
  }
  logAudit({ plantId: pid, actor: req.user!, action: 'customer.updated', entityType: 'customer', entityId: req.params.id, ip: req.ip });
  res.json(db.prepare('SELECT * FROM customers WHERE id = ? AND plant_id = ?').get(req.params.id, pid));
});

// Multiple locations per customer (LOC-0001, LOC-0002, ...)
const locationSchema = z.object({
  label: z.string().trim().min(1).max(60),
  short_name: z.string().trim().max(100).optional().default(''),
  location_type: z.enum(['home', 'office', 'shop', 'branch', 'other']).default('home'),
  address: z.string().trim().max(260).optional().default(''),
  area: z.string().trim().max(120).optional().default(''),
  house_no: z.string().trim().max(80).optional().default(''),
  landmark: z.string().trim().max(160).optional().default(''),
  contact_person: z.string().trim().max(100).optional().default(''),
  contact_phone: z.string().trim().max(30).optional().default(''),
  maps_url: z.string().trim().max(400).optional().default(''),
  lat: z.number().nullable().optional(),
  lng: z.number().nullable().optional(),
  instructions: z.string().max(400).optional().default(''),
  is_primary: z.boolean().optional().default(false),
  status: z.enum(['active', 'inactive']).optional().default('active'),
});

plantRouter.get('/customers/:id/locations', requirePermission('manage_customers'), (req, res) => {
  const pid = req.plantId!;
  res.json(db.prepare(`
    SELECT * FROM customer_locations WHERE plant_id = ? AND customer_id = ? ORDER BY is_primary DESC, created_at ASC
  `).all(pid, req.params.id));
});

plantRouter.post('/customers/:id/locations', requirePermission('manage_customers'), (req, res) => {
  const parsed = locationSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid location details' });
    return;
  }
  const d = parsed.data;
  if (!isSafeHttpUrl(d.maps_url)) {
    res.status(400).json({ error: 'Google Maps URL must start with http:// or https://' });
    return;
  }
  const pid = req.plantId!;
  const cust = db.prepare('SELECT id, name, short_name, phone FROM customers WHERE id = ? AND plant_id = ?').get(req.params.id, pid) as { id: string; name: string; short_name: string; phone: string } | undefined;
  if (!cust) {
    res.status(404).json({ error: 'Customer not found' });
    return;
  }
  const now = new Date().toISOString();
  const id = newId('loc');
  withTransaction(() => {
    if (d.is_primary) {
      db.prepare(`UPDATE customer_locations SET is_primary = 0 WHERE customer_id = ? AND plant_id = ?`).run(cust.id, pid);
    }
    const locCode = nextLocationCode(pid);
    db.prepare(`
      INSERT INTO customer_locations (
        id, plant_id, customer_id, location_code, label, short_name, location_type,
        address, area, house_no, landmark, contact_person, contact_phone, maps_url,
        lat, lng, instructions, is_primary, status, created_at, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `).run(
      id, pid, cust.id, locCode, d.label, d.short_name || cust.short_name || cust.name, d.location_type,
      d.address, d.area, d.house_no, d.landmark, d.contact_person || cust.name, d.contact_phone || cust.phone,
      d.maps_url, d.lat ?? null, d.lng ?? null, d.instructions, d.is_primary ? 1 : 0, d.status, now, now
    );
  });
  res.status(201).json(db.prepare('SELECT * FROM customer_locations WHERE id = ? AND plant_id = ?').get(id, pid));
});

plantRouter.put('/customers/:id/locations/:locId', requirePermission('manage_customers'), (req, res) => {
  const parsed = locationSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid location details' });
    return;
  }
  const d = parsed.data;
  if (!isSafeHttpUrl(d.maps_url)) {
    res.status(400).json({ error: 'Google Maps URL must start with http:// or https://' });
    return;
  }
  const pid = req.plantId!;
  const now = new Date().toISOString();
  const updated = withTransaction(() => {
    if (d.is_primary) {
      db.prepare(`UPDATE customer_locations SET is_primary = 0 WHERE customer_id = ? AND plant_id = ?`).run(req.params.id, pid);
    }
    const info = db.prepare(`
      UPDATE customer_locations SET
        label = ?, short_name = ?, location_type = ?, address = ?, area = ?, house_no = ?, landmark = ?,
        contact_person = ?, contact_phone = ?, maps_url = ?, lat = ?, lng = ?, instructions = ?,
        is_primary = ?, status = ?, updated_at = ?
      WHERE id = ? AND customer_id = ? AND plant_id = ?
    `).run(
      d.label, d.short_name, d.location_type, d.address, d.area, d.house_no, d.landmark,
      d.contact_person, d.contact_phone, d.maps_url, d.lat ?? null, d.lng ?? null, d.instructions,
      d.is_primary ? 1 : 0, d.status, now, req.params.locId, req.params.id, pid
    );
    return info.changes;
  });
  if (updated === 0) {
    res.status(404).json({ error: 'Location not found' });
    return;
  }
  res.json(db.prepare('SELECT * FROM customer_locations WHERE id = ? AND plant_id = ?').get(req.params.locId, pid));
});

plantRouter.get('/customers/:id/profile', requirePermission('manage_customers'), (req, res) => {
  const pid = req.plantId!;
  const customer = db.prepare(`
    SELECT c.*, r.name as rider_name
    FROM customers c LEFT JOIN riders r ON r.id = c.assigned_rider_id AND r.plant_id = c.plant_id
    WHERE c.id = ? AND c.plant_id = ?
  `).get(req.params.id, pid);
  if (!customer) {
    res.status(404).json({ error: 'Customer not found' });
    return;
  }
  const locations = db.prepare(`SELECT * FROM customer_locations WHERE plant_id = ? AND customer_id = ? ORDER BY is_primary DESC, created_at ASC`).all(pid, req.params.id);
  const schedules = db.prepare(`
    SELECT ds.*, r.name as rider_name, cl.location_code, cl.label as location_label
    FROM delivery_schedules ds
    LEFT JOIN riders r ON r.id = ds.rider_id
    LEFT JOIN customer_locations cl ON cl.id = ds.location_id
    WHERE ds.plant_id = ? AND ds.customer_id = ?
    ORDER BY ds.created_at DESC
  `).all(pid, req.params.id);
  const sales = db.prepare(`SELECT * FROM sales WHERE plant_id = ? AND customer_id = ? ORDER BY created_at DESC LIMIT 100`).all(pid, req.params.id);
  const deliveries = db.prepare(`
    SELECT d.*, r.name as rider_name, cl.location_code, cl.label as location_label
    FROM deliveries d
    LEFT JOIN riders r ON r.id = d.rider_id
    LEFT JOIN customer_locations cl ON cl.id = d.location_id
    WHERE d.plant_id = ? AND d.customer_id = ? ORDER BY d.created_at DESC LIMIT 100
  `).all(pid, req.params.id);
  const payments = db.prepare(`
    SELECT * FROM payments WHERE plant_id = ? AND party_type = 'customer' AND party_id = ? ORDER BY created_at DESC LIMIT 100
  `).all(pid, req.params.id);
  const bottleTransactions = db.prepare(`
    SELECT * FROM bottle_transactions WHERE plant_id = ? AND customer_id = ? ORDER BY created_at DESC LIMIT 100
  `).all(pid, req.params.id);
  res.json({ customer, locations, schedules, sales, deliveries, payments, bottleTransactions });
});

plantRouter.post('/customers/:id/collect-payment', requirePermission('create_sales'), (req, res) => {
  const parsed = z.object({
    amount: z.number().positive(),
    method: z.enum(['cash', 'bank_transfer', 'jazzcash', 'easypaisa']),
    reference_no: z.string().max(80).optional().default(''),
    notes: z.string().max(300).optional().default(''),
  }).safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Enter a valid payment amount and method.' });
    return;
  }
  const pid = req.plantId!;
  const d = parsed.data;
  const cust = db.prepare('SELECT id, name, outstanding_balance FROM customers WHERE id = ? AND plant_id = ?').get(req.params.id, pid) as {
    id: string; name: string; outstanding_balance: number;
  } | undefined;
  if (!cust) {
    res.status(404).json({ error: 'Customer not found' });
    return;
  }

  const now = new Date().toISOString();
  const today = todayISO();
  const payId = newId('pay');

  withTransaction(() => {
    db.prepare(`
      UPDATE customers SET outstanding_balance = MAX(0, outstanding_balance - ?), total_payments = total_payments + ?, updated_at = ?
      WHERE id = ? AND plant_id = ?
    `).run(d.amount, d.amount, now, cust.id, pid);

    db.prepare(`
      INSERT INTO payments (id, plant_id, party_type, party_id, party_name, amount, direction, method, reference_no, payment_date, notes, created_by, created_at)
      VALUES (?, ?, 'customer', ?, ?, ?, 'in', ?, ?, ?, ?, ?, ?)
    `).run(payId, pid, cust.id, cust.name, d.amount, d.method, d.reference_no, today, d.notes || 'Balance collection', req.user!.id, now);

    const account = d.method === 'cash' ? 'cash' : 'bank';
    recordLedgerEntry({ plantId: pid, entryDate: today, account, debit: d.amount, credit: 0, description: `Payment received from ${cust.name}`, refType: 'payment', refId: payId });
    recordLedgerEntry({ plantId: pid, entryDate: today, account: 'receivable', debit: 0, credit: d.amount, description: `Receivable settled by ${cust.name}`, refType: 'payment', refId: payId });

    createNotification({
      plantId: pid,
      title: 'Payment Received',
      message: `PKR ${d.amount.toLocaleString()} received from ${cust.name} via ${d.method}.`,
      type: 'success',
    });
  });

  logAudit({ plantId: pid, actor: req.user!, action: 'customer.payment_collected', entityType: 'payment', entityId: payId, details: { customer: cust.name, amount: d.amount }, ip: req.ip });
  res.status(201).json({ ok: true });
});

// ─────────────────────────────────────────────────────────────────────────────
// POS COUNTER & WATER SALES
// ─────────────────────────────────────────────────────────────────────────────
plantRouter.get('/sales', requirePermission('create_sales'), (req, res) => {
  const pid = req.plantId!;
  const { start, end } = resolveDateRange(String(req.query.range || 'last_30'), String(req.query.from || ''), String(req.query.to || ''));
  const search = String(req.query.search || '').trim();
  const source = String(req.query.source || '').trim();
  const status = String(req.query.status || '').trim();
  let sql = `
    SELECT s.*, e.name as employee_name, r.name as rider_name
    FROM sales s
    LEFT JOIN employees e ON e.id = s.employee_id
    LEFT JOIN riders r ON r.id = s.rider_id
    WHERE s.plant_id = ? AND s.sale_date BETWEEN ? AND ?
  `;
  const params: string[] = [pid, start, end];
  if (search) {
    sql += ` AND (s.invoice_no LIKE ? OR s.customer_name LIKE ?)`;
    params.push(`%${search}%`, `%${search}%`);
  }
  if (source) {
    sql += ` AND s.sale_source = ?`;
    params.push(source);
  }
  if (status) {
    sql += ` AND s.status = ?`;
    params.push(status);
  }
  sql += ` ORDER BY s.created_at DESC`;
  res.json(db.prepare(sql).all(...params));
});

plantRouter.get('/sales/:id', requirePermission('create_sales'), (req, res) => {
  const pid = req.plantId!;
  const sale = db.prepare('SELECT * FROM sales WHERE id = ? AND plant_id = ?').get(req.params.id, pid);
  if (!sale) {
    res.status(404).json({ error: 'Sale invoice not found' });
    return;
  }
  const items = db.prepare('SELECT * FROM sale_items WHERE sale_id = ? AND plant_id = ?').all(req.params.id, pid);
  const plant = db.prepare('SELECT name, phone, address, city, invoice_footer FROM plants WHERE id = ?').get(pid);
  res.json({ sale, items, plant });
});

const createSaleSchema = z.object({
  customer_id: z.string().nullable().optional(),
  walk_in_name: z.string().trim().max(120).optional(),
  walk_in_phone: z.string().trim().max(30).optional(),
  bottle_mode: z.enum(['customer_owned_refill', 'new_bottle_only', 'new_bottle_with_water']),
  sale_source: z.enum(['counter', 'home_delivery', 'office_delivery', 'refill', 'new_bottle']).optional(),
  employee_id: z.string().nullable().optional(),
  rider_id: z.string().nullable().optional(),
  water_qty: z.number().int().min(0).default(0),
  bottle_qty: z.number().int().min(0).default(0),
  delivery_charge: z.number().min(0).default(0),
  discount_amount: z.number().min(0).default(0),
  payment_method: z.enum(['cash', 'bank_transfer', 'jazzcash', 'easypaisa', 'credit']),
  paid_amount: z.number().min(0).optional(),
  notes: z.string().max(400).optional().default(''),
  sale_date: z.string().optional(),
});

plantRouter.post('/sales', requirePermission('create_sales'), (req, res) => {
  const parsed = createSaleSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid sale entry' });
    return;
  }
  const d = parsed.data;
  const pid = req.plantId!;
  const plant = db.prepare('SELECT water_price, bottle_price, low_stock_threshold FROM plants WHERE id = ?').get(pid) as {
    water_price: number; bottle_price: number; low_stock_threshold: number;
  };

  // Enforce strict bottle ownership separation
  const effectiveWaterQty = d.bottle_mode === 'new_bottle_only' ? 0 : d.water_qty;
  const effectiveBottleQty = d.bottle_mode === 'customer_owned_refill' ? 0 : d.bottle_qty;

  if (effectiveWaterQty <= 0 && effectiveBottleQty <= 0) {
    res.status(400).json({ error: 'Enter at least 1 water refill or 1 new bottle quantity.' });
    return;
  }

  const waterAmount = effectiveWaterQty * Number(plant.water_price);
  const bottleAmount = effectiveBottleQty * Number(plant.bottle_price);
  const gross = waterAmount + bottleAmount + d.delivery_charge;
  const discount = Math.min(gross, d.discount_amount);
  const totalAmount = Math.max(0, gross - discount);

  let paidAmount = d.payment_method === 'credit' ? 0 : (d.paid_amount ?? totalAmount);
  paidAmount = Math.min(totalAmount, Math.max(0, paidAmount));
  const dueAmount = Math.max(0, totalAmount - paidAmount);
  const paymentStatus: 'paid' | 'partial' | 'credit' = dueAmount === 0 ? 'paid' : paidAmount > 0 ? 'partial' : 'credit';

  const saleDate = d.sale_date && /^\d{4}-\d{2}-\d{2}$/.test(d.sale_date) ? d.sale_date : todayISO();
  const now = new Date().toISOString();

  try {
    const created = withTransaction(() => {
      let customerId: string | null = d.customer_id || null;
      let customerName = d.walk_in_name?.trim() || 'Walk-in Customer';

      if (customerId) {
        const c = db.prepare('SELECT id, name FROM customers WHERE id = ? AND plant_id = ?').get(customerId, pid) as { id: string; name: string } | undefined;
        if (!c) throw new Error('Selected customer not found');
        customerName = c.name;
      } else if (d.walk_in_name && d.walk_in_phone) {
        // Optionally persist walk-in customer
        customerId = newId('cst');
        db.prepare(`
          INSERT INTO customers (id, plant_id, name, phone, customer_type, registration_date, created_at, updated_at)
          VALUES (?, ?, ?, ?, 'walk_in', ?, ?, ?)
        `).run(customerId, pid, d.walk_in_name.trim(), d.walk_in_phone.trim(), saleDate, now, now);
      }

      if (dueAmount > 0 && !customerId) {
        throw new Error('Select or register a customer to record a Credit / Outstanding sale.');
      }

      const invNo = nextInvoiceNo(pid);
      const saleId = newId('sal');
      const inferredSource = d.sale_source
        || (d.bottle_mode === 'new_bottle_only' ? 'new_bottle' : d.bottle_mode === 'customer_owned_refill' ? 'refill' : 'counter');
      const channel = (inferredSource === 'home_delivery' || inferredSource === 'office_delivery') ? 'delivery' : 'pos';

      db.prepare(`
        INSERT INTO sales (
          id, plant_id, invoice_no, customer_id, customer_name, channel, sale_source, employee_id, rider_id,
          water_qty, water_unit_price, water_amount, bottle_qty, bottle_unit_price, bottle_amount,
          delivery_charge, discount_amount, total_amount, paid_amount, due_amount, payment_method,
          payment_status, status, notes, created_by, sale_date, created_at, updated_at
        )
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'completed', ?, ?, ?, ?, ?)
      `).run(
        saleId, pid, invNo, customerId, customerName, channel, inferredSource, d.employee_id || null, d.rider_id || null,
        effectiveWaterQty, plant.water_price, waterAmount,
        effectiveBottleQty, plant.bottle_price, bottleAmount,
        d.delivery_charge, discount, totalAmount, paidAmount, dueAmount,
        d.payment_method, paymentStatus, d.notes, req.user!.id, saleDate, now, now
      );

      if (effectiveWaterQty > 0) {
        db.prepare(`
          INSERT INTO sale_items (id, plant_id, sale_id, item_type, description, qty, unit_price, line_total)
          VALUES (?, ?, ?, 'water_refill', '19L Water Filling (Refill)', ?, ?, ?)
        `).run(newId('sit'), pid, saleId, effectiveWaterQty, plant.water_price, waterAmount);
      }
      if (effectiveBottleQty > 0) {
        db.prepare(`
          INSERT INTO sale_items (id, plant_id, sale_id, item_type, description, qty, unit_price, line_total)
          VALUES (?, ?, ?, 'new_bottle', 'New 19L Bottle (Ownership Transferred)', ?, ?, ?)
        `).run(newId('sit'), pid, saleId, effectiveBottleQty, plant.bottle_price, bottleAmount);
      }
      if (d.delivery_charge > 0) {
        db.prepare(`
          INSERT INTO sale_items (id, plant_id, sale_id, item_type, description, qty, unit_price, line_total)
          VALUES (?, ?, ?, 'delivery_fee', 'Delivery Charge', 1, ?, ?)
        `).run(newId('sit'), pid, saleId, d.delivery_charge, d.delivery_charge);
      }

      // Inventory updates
      if (effectiveBottleQty > 0) {
        db.prepare(`
          UPDATE inventory SET new_bottle_stock = MAX(0, new_bottle_stock - ?), sold_bottles = sold_bottles + ?, updated_at = ?
          WHERE plant_id = ?
        `).run(effectiveBottleQty, effectiveBottleQty, now, pid);
        db.prepare(`
          INSERT INTO bottle_transactions (id, plant_id, tx_type, quantity, direction, customer_id, sale_id, notes, created_by, tx_date, created_at)
          VALUES (?, ?, 'sale_new', ?, 'out', ?, ?, ?, ?, ?, ?)
        `).run(newId('btx'), pid, effectiveBottleQty, customerId, saleId, `Ownership transferred on ${invNo}`, req.user!.id, saleDate, now);
      }
      if (effectiveWaterQty > 0) {
        db.prepare(`
          UPDATE inventory SET filled_bottles = MAX(0, filled_bottles - ?), updated_at = ? WHERE plant_id = ?
        `).run(effectiveWaterQty, now, pid);
      }

      // Update customer stats & bottle ownership
      if (customerId) {
        db.prepare(`
          UPDATE customers SET
            owned_bottles = owned_bottles + ?,
            total_water_purchased = total_water_purchased + ?,
            total_bottles_purchased = total_bottles_purchased + ?,
            total_payments = total_payments + ?,
            outstanding_balance = outstanding_balance + ?,
            updated_at = ?
          WHERE id = ? AND plant_id = ?
        `).run(effectiveBottleQty, effectiveWaterQty, effectiveBottleQty, paidAmount, dueAmount, now, customerId, pid);
      }

      // Payment record
      if (paidAmount > 0) {
        db.prepare(`
          INSERT INTO payments (id, plant_id, party_type, party_id, party_name, sale_id, amount, direction, method, payment_date, notes, created_by, created_at)
          VALUES (?, ?, 'customer', ?, ?, ?, ?, 'in', ?, ?, ?, ?, ?)
        `).run(newId('pay'), pid, customerId, customerName, saleId, paidAmount, d.payment_method, saleDate, `Invoice ${invNo}`, req.user!.id, now);
      }

      // Transaction-based accounting ledger
      if (paidAmount > 0) {
        recordLedgerEntry({
          plantId: pid,
          entryDate: saleDate,
          account: d.payment_method === 'cash' ? 'cash' : 'bank',
          debit: paidAmount,
          credit: 0,
          description: `Sale ${invNo} (${customerName})`,
          refType: 'sale',
          refId: saleId,
        });
      }
      if (dueAmount > 0) {
        recordLedgerEntry({
          plantId: pid,
          entryDate: saleDate,
          account: 'receivable',
          debit: dueAmount,
          credit: 0,
          description: `Credit due ${invNo} (${customerName})`,
          refType: 'sale',
          refId: saleId,
        });
      }
      if (waterAmount > 0) {
        recordLedgerEntry({ plantId: pid, entryDate: saleDate, account: 'revenue_water', debit: 0, credit: waterAmount, description: `Water refill ${invNo}`, refType: 'sale', refId: saleId });
      }
      if (bottleAmount > 0) {
        recordLedgerEntry({ plantId: pid, entryDate: saleDate, account: 'revenue_bottle', debit: 0, credit: bottleAmount, description: `Bottle sale ${invNo}`, refType: 'sale', refId: saleId });
      }
      if (d.delivery_charge > 0) {
        recordLedgerEntry({ plantId: pid, entryDate: saleDate, account: 'revenue_delivery', debit: 0, credit: d.delivery_charge, description: `Delivery fee ${invNo}`, refType: 'sale', refId: saleId });
      }

      // Low stock check
      const invAfter = db.prepare('SELECT filled_bottles FROM inventory WHERE plant_id = ?').get(pid) as { filled_bottles: number };
      if (invAfter.filled_bottles <= plant.low_stock_threshold) {
        createNotification({
          plantId: pid,
          title: 'Low Filled Bottle Stock',
          message: `Only ${invAfter.filled_bottles} filled bottles remain in stock (threshold: ${plant.low_stock_threshold}).`,
          type: 'warning',
        });
      }

      return { id: saleId, invoice_no: invNo };
    });

    logAudit({ plantId: pid, actor: req.user!, action: 'sale.created', entityType: 'sale', entityId: created.id, details: { invoice_no: created.invoice_no, total: totalAmount }, ip: req.ip });
    const sale = db.prepare('SELECT * FROM sales WHERE id = ? AND plant_id = ?').get(created.id, pid);
    const items = db.prepare('SELECT * FROM sale_items WHERE sale_id = ? AND plant_id = ?').all(created.id, pid);
    res.status(201).json({ sale, items });
  } catch (err) {
    res.status(400).json({ error: (err as Error).message || 'Could not complete sale' });
  }
});

// Collect partial/full payment on a specific sale invoice
plantRouter.post('/sales/:id/pay', requirePermission('create_sales'), (req, res) => {
  const parsed = z.object({
    amount: z.number().positive(),
    payment_method: z.enum(['cash', 'bank_transfer', 'jazzcash', 'easypaisa']),
    reference_no: z.string().max(80).optional().default(''),
    notes: z.string().max(300).optional().default(''),
  }).safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Enter a valid payment amount and method.' });
    return;
  }
  const pid = req.plantId!;
  const d = parsed.data;
  const sale = db.prepare(`SELECT * FROM sales WHERE id = ? AND plant_id = ?`).get(req.params.id, pid) as Record<string, unknown> | undefined;
  if (!sale) {
    res.status(404).json({ error: 'Sale invoice not found' });
    return;
  }
  if (sale.status === 'cancelled') {
    res.status(400).json({ error: 'Cannot collect payment on a cancelled invoice.' });
    return;
  }
  const currentDue = Number(sale.due_amount || 0);
  if (currentDue <= 0) {
    res.status(400).json({ error: 'This invoice is already fully paid.' });
    return;
  }
  const applyAmt = Math.min(currentDue, d.amount);
  const newPaid = Number(sale.paid_amount || 0) + applyAmt;
  const newDue = Math.max(0, currentDue - applyAmt);
  const newPayStatus = newDue === 0 ? 'paid' : 'partial';
  const today = todayISO();
  const now = new Date().toISOString();
  const payId = newId('pay');

  withTransaction(() => {
    db.prepare(`
      UPDATE sales SET paid_amount = ?, due_amount = ?, payment_status = ?, updated_at = ? WHERE id = ? AND plant_id = ?
    `).run(newPaid, newDue, newPayStatus, now, String(sale.id), pid);

    if (sale.customer_id) {
      db.prepare(`
        UPDATE customers SET outstanding_balance = MAX(0, outstanding_balance - ?), total_payments = total_payments + ?, updated_at = ?
        WHERE id = ? AND plant_id = ?
      `).run(applyAmt, applyAmt, now, String(sale.customer_id), pid);
    }

    db.prepare(`
      INSERT INTO payments (id, plant_id, party_type, party_id, party_name, sale_id, amount, direction, method, reference_no, payment_date, notes, created_by, created_at)
      VALUES (?, ?, 'customer', ?, ?, ?, ?, 'in', ?, ?, ?, ?, ?, ?)
    `).run(payId, pid, sale.customer_id ? String(sale.customer_id) : null, String(sale.customer_name), String(sale.id), applyAmt, d.payment_method, d.reference_no, today, d.notes || `Partial payment for ${String(sale.invoice_no)}`, req.user!.id, now);

    recordLedgerEntry({ plantId: pid, entryDate: today, account: d.payment_method === 'cash' ? 'cash' : 'bank', debit: applyAmt, credit: 0, description: `Payment ${String(sale.invoice_no)}`, refType: 'payment', refId: payId });
    recordLedgerEntry({ plantId: pid, entryDate: today, account: 'receivable', debit: 0, credit: applyAmt, description: `Receivable settled ${String(sale.invoice_no)}`, refType: 'payment', refId: payId });
  });

  logAudit({ plantId: pid, actor: req.user!, action: 'sale.payment_collected', entityType: 'sale', entityId: String(sale.id), details: { amount: applyAmt, newDue }, ip: req.ip });
  res.json(db.prepare('SELECT * FROM sales WHERE id = ? AND plant_id = ?').get(String(sale.id), pid));
});

// Cancel a sale with full reversal of inventory, customer balances, and ledger (zero duplicates!)
plantRouter.post('/sales/:id/cancel', requirePermission('create_sales'), (req, res) => {
  const parsed = z.object({ reason: z.string().trim().min(2).max(300) }).safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Provide a reason for cancelling this sale.' });
    return;
  }
  const pid = req.plantId!;
  const sale = db.prepare(`SELECT * FROM sales WHERE id = ? AND plant_id = ?`).get(req.params.id, pid) as Record<string, unknown> | undefined;
  if (!sale) {
    res.status(404).json({ error: 'Sale invoice not found' });
    return;
  }
  if (sale.status === 'cancelled') {
    res.status(409).json({ error: 'Sale is already cancelled.' });
    return;
  }
  const now = new Date().toISOString();
  const today = todayISO();
  const waterQty = Number(sale.water_qty || 0);
  const bottleQty = Number(sale.bottle_qty || 0);
  const paidAmt = Number(sale.paid_amount || 0);
  const refundedSoFar = Number(sale.refund_amount || 0);
  const dueAmt = Number(sale.due_amount || 0);
  const refundableCash = Math.max(0, paidAmt - refundedSoFar);

  withTransaction(() => {
    db.prepare(`
      UPDATE sales SET status = 'cancelled', refund_amount = ?, due_amount = 0, cancelled_reason = ?, cancelled_at = ?, updated_at = ?
      WHERE id = ? AND plant_id = ?
    `).run(paidAmt, parsed.data.reason, now, now, String(sale.id), pid);

    if (waterQty > 0) {
      db.prepare(`UPDATE inventory SET filled_bottles = filled_bottles + ?, updated_at = ? WHERE plant_id = ?`).run(waterQty, now, pid);
    }
    if (bottleQty > 0) {
      db.prepare(`UPDATE inventory SET new_bottle_stock = new_bottle_stock + ?, sold_bottles = MAX(0, sold_bottles - ?), updated_at = ? WHERE plant_id = ?`).run(bottleQty, bottleQty, now, pid);
      db.prepare(`
        INSERT INTO bottle_transactions (id, plant_id, tx_type, quantity, direction, customer_id, sale_id, notes, created_by, tx_date, created_at)
        VALUES (?, ?, 'adjustment', ?, 'in', ?, ?, ?, ?, ?, ?)
      `).run(newId('btx'), pid, bottleQty, sale.customer_id ? String(sale.customer_id) : null, String(sale.id), `Cancelled sale ${String(sale.invoice_no)}`, req.user!.id, today, now);
    }
    if (sale.customer_id) {
      db.prepare(`
        UPDATE customers SET
          owned_bottles = MAX(0, owned_bottles - ?),
          total_water_purchased = MAX(0, total_water_purchased - ?),
          total_bottles_purchased = MAX(0, total_bottles_purchased - ?),
          total_payments = MAX(0, total_payments - ?),
          outstanding_balance = MAX(0, outstanding_balance - ?),
          updated_at = ?
        WHERE id = ? AND plant_id = ?
      `).run(bottleQty, waterQty, bottleQty, refundableCash, dueAmt, now, String(sale.customer_id), pid);
    }
    if (refundableCash > 0) {
      const refPayId = newId('pay');
      const method = String(sale.payment_method || 'cash') === 'credit' ? 'cash' : String(sale.payment_method || 'cash');
      db.prepare(`
        INSERT INTO payments (id, plant_id, party_type, party_id, party_name, sale_id, amount, direction, method, payment_date, notes, created_by, created_at)
        VALUES (?, ?, 'customer', ?, ?, ?, ?, 'out', ?, ?, ?, ?, ?)
      `).run(refPayId, pid, sale.customer_id ? String(sale.customer_id) : null, String(sale.customer_name), String(sale.id), refundableCash, method, today, `Reversal for cancelled ${String(sale.invoice_no)}`, req.user!.id, now);
      recordLedgerEntry({ plantId: pid, entryDate: today, account: method === 'cash' ? 'cash' : 'bank', debit: 0, credit: refundableCash, description: `Cancelled sale refund ${String(sale.invoice_no)}`, refType: 'sale_cancel', refId: String(sale.id) });
    }
    if (dueAmt > 0) {
      recordLedgerEntry({ plantId: pid, entryDate: today, account: 'receivable', debit: 0, credit: dueAmt, description: `Cancelled receivable ${String(sale.invoice_no)}`, refType: 'sale_cancel', refId: String(sale.id) });
    }
    if (Number(sale.water_amount || 0) > 0) {
      recordLedgerEntry({ plantId: pid, entryDate: today, account: 'revenue_water', debit: Number(sale.water_amount), credit: 0, description: `Reversed water sale ${String(sale.invoice_no)}`, refType: 'sale_cancel', refId: String(sale.id) });
    }
    if (Number(sale.bottle_amount || 0) > 0) {
      recordLedgerEntry({ plantId: pid, entryDate: today, account: 'revenue_bottle', debit: Number(sale.bottle_amount), credit: 0, description: `Reversed bottle sale ${String(sale.invoice_no)}`, refType: 'sale_cancel', refId: String(sale.id) });
    }
  });

  logAudit({ plantId: pid, actor: req.user!, action: 'sale.cancelled', entityType: 'sale', entityId: String(sale.id), details: { reason: parsed.data.reason }, ip: req.ip });
  res.json(db.prepare('SELECT * FROM sales WHERE id = ? AND plant_id = ?').get(String(sale.id), pid));
});

// Refund a sale (partial or full) cleanly
plantRouter.post('/sales/:id/refund', requirePermission('create_sales'), (req, res) => {
  const parsed = z.object({
    amount: z.number().positive(),
    payment_method: z.enum(['cash', 'bank_transfer', 'jazzcash', 'easypaisa']).default('cash'),
    reason: z.string().trim().min(2).max(300),
  }).safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid refund details' });
    return;
  }
  const pid = req.plantId!;
  const d = parsed.data;
  const sale = db.prepare(`SELECT * FROM sales WHERE id = ? AND plant_id = ?`).get(req.params.id, pid) as Record<string, unknown> | undefined;
  if (!sale) {
    res.status(404).json({ error: 'Sale invoice not found' });
    return;
  }
  if (sale.status === 'cancelled') {
    res.status(400).json({ error: 'Cancelled sales are already reversed.' });
    return;
  }
  const paidAmt = Number(sale.paid_amount || 0);
  const existingRefund = Number(sale.refund_amount || 0);
  const remainingRefundable = Math.max(0, paidAmt - existingRefund);
  if (d.amount > remainingRefundable) {
    res.status(400).json({ error: `Refund exceeds refundable paid balance (PKR ${remainingRefundable.toLocaleString()}).` });
    return;
  }
  const newRefundTotal = existingRefund + d.amount;
  const nextStatus = newRefundTotal >= Number(sale.total_amount || 0) ? 'refunded' : 'completed';
  const today = todayISO();
  const now = new Date().toISOString();

  withTransaction(() => {
    db.prepare(`
      UPDATE sales SET refund_amount = ?, status = ?, cancelled_reason = ?, updated_at = ?
      WHERE id = ? AND plant_id = ?
    `).run(newRefundTotal, nextStatus, d.reason, now, String(sale.id), pid);

    if (sale.customer_id) {
      db.prepare(`UPDATE customers SET total_payments = MAX(0, total_payments - ?), updated_at = ? WHERE id = ? AND plant_id = ?`).run(d.amount, now, String(sale.customer_id), pid);
    }

    const refPayId = newId('pay');
    db.prepare(`
      INSERT INTO payments (id, plant_id, party_type, party_id, party_name, sale_id, amount, direction, method, payment_date, notes, created_by, created_at)
      VALUES (?, ?, 'customer', ?, ?, ?, ?, 'out', ?, ?, ?, ?, ?)
    `).run(refPayId, pid, sale.customer_id ? String(sale.customer_id) : null, String(sale.customer_name), String(sale.id), d.amount, d.payment_method, today, `Refund ${String(sale.invoice_no)}: ${d.reason}`, req.user!.id, now);

    recordLedgerEntry({ plantId: pid, entryDate: today, account: 'refunds', debit: d.amount, credit: 0, description: `Refund ${String(sale.invoice_no)}: ${d.reason}`, refType: 'sale_refund', refId: refPayId });
    recordLedgerEntry({ plantId: pid, entryDate: today, account: d.payment_method === 'cash' ? 'cash' : 'bank', debit: 0, credit: d.amount, description: `Refund paid ${String(sale.invoice_no)}`, refType: 'sale_refund', refId: refPayId });
  });

  logAudit({ plantId: pid, actor: req.user!, action: 'sale.refunded', entityType: 'sale', entityId: String(sale.id), details: { amount: d.amount, reason: d.reason }, ip: req.ip });
  res.json(db.prepare('SELECT * FROM sales WHERE id = ? AND plant_id = ?').get(String(sale.id), pid));
});

// ─────────────────────────────────────────────────────────────────────────────
// RIDERS & MOBILE RIDER PORTAL
// ─────────────────────────────────────────────────────────────────────────────
plantRouter.get('/riders', requirePermission('manage_riders'), (req, res) => {
  const pid = req.plantId!;
  const today = todayISO();
  const activeOnly = String(req.query.active || '') === '1';
  let sql = `
    SELECT r.*, u.email as login_email, u.is_active as login_active,
      e.id as employee_id, e.designation, e.status as employee_status,
      (SELECT COUNT(*) FROM deliveries d WHERE d.rider_id = r.id AND d.scheduled_date = ? AND d.status IN ('assigned', 'out_for_delivery', 'pending')) as pending_today,
      (SELECT COUNT(*) FROM deliveries d WHERE d.rider_id = r.id AND d.scheduled_date = ? AND d.status IN ('delivered', 'partially_delivered')) as completed_today,
      (SELECT COUNT(*) FROM deliveries d WHERE d.rider_id = r.id AND d.scheduled_date = ? AND d.status = 'failed') as failed_today,
      (SELECT COALESCE(SUM(collected_amount), 0) FROM deliveries d WHERE d.rider_id = r.id AND d.scheduled_date = ?) as cash_today
    FROM riders r
    LEFT JOIN employees e ON e.linked_rider_id = r.id
    LEFT JOIN users u ON u.id = r.user_id
    WHERE r.plant_id = ?
  `;
  const params: string[] = [today, today, today, today, pid];
  if (activeOnly) {
    sql += ` AND r.status = 'active'`;
  }
  sql += ` ORDER BY r.status ASC, r.name ASC`;
  res.json(db.prepare(sql).all(...params));
});

plantRouter.get('/riders/daily-summary', requirePermission('manage_riders'), (req, res) => {
  const pid = req.plantId!;
  const date = /^\d{4}-\d{2}-\d{2}$/.test(String(req.query.date || '')) ? String(req.query.date) : todayISO();
  const rows = db.prepare(`
    SELECT
      r.id as rider_id, r.name, r.phone, r.area, r.status,
      COALESCE(e.designation, 'Rider') as designation,
      COUNT(d.id) as assigned,
      SUM(CASE WHEN d.status = 'delivered' THEN 1 ELSE 0 END) as completed,
      SUM(CASE WHEN d.status IN ('pending', 'assigned', 'out_for_delivery') THEN 1 ELSE 0 END) as pending,
      SUM(CASE WHEN d.status = 'failed' THEN 1 ELSE 0 END) as failed,
      SUM(CASE WHEN d.status = 'partially_delivered' THEN 1 ELSE 0 END) as partially_delivered,
      COALESCE(SUM(d.requested_water_qty + d.requested_bottle_qty), 0) as bottles_assigned,
      COALESCE(SUM(d.delivered_water_qty + d.delivered_bottle_qty), 0) as bottles_delivered,
      COALESCE(SUM(d.returned_empty_qty), 0) as empties_collected,
      COALESCE(SUM(d.collected_amount), 0) as cash_collected,
      COALESCE(SUM(CASE WHEN d.status IN ('delivered', 'partially_delivered') THEN d.total_amount ELSE 0 END), 0) as total_billed
    FROM riders r
    LEFT JOIN employees e ON e.linked_rider_id = r.id
    LEFT JOIN deliveries d ON d.rider_id = r.id AND d.scheduled_date = ?
    WHERE r.plant_id = ?
    GROUP BY r.id
    ORDER BY r.status ASC, r.name ASC
  `).all(date, pid);
  res.json({ date, riders: rows });
});

plantRouter.post('/riders', requirePermission('manage_riders'), (_req, res) => {
  res.status(409).json({
    error: 'Direct rider creation is disabled to prevent duplicate records. Add riders through Employees → Add New Employee with Designation set to Rider or Delivery Staff.',
  });
});

plantRouter.put('/riders/:id', requirePermission('manage_riders'), (_req, res) => {
  res.status(409).json({
    error: 'Edit rider details and designation through the centralized Employees module.',
  });
});

// Rider Portal (Mobile-friendly 6 organized delivery sections)
plantRouter.get('/rider/portal', requirePermission('manage_deliveries'), (req, res) => {
  const pid = req.plantId!;
  const today = todayISO();
  const monthStart = `${today.slice(0, 7)}-01`;
  const rider = db.prepare(`SELECT * FROM riders WHERE plant_id = ? AND user_id = ?`).get(pid, req.user!.id) as { id: string; name: string; salary?: number; area?: string; phone?: string } | undefined;

  if (!rider) {
    res.status(404).json({ error: 'No rider profile is linked to this login account.' });
    return;
  }

  const allRiderDeliveries = db.prepare(`
    SELECT d.*, c.name as customer_name, COALESCE(NULLIF(c.short_name, ''), c.name) as short_name,
           c.customer_code, c.phone as customer_phone, c.whatsapp as customer_whatsapp,
           COALESCE(NULLIF(cl.address, ''), c.address) as customer_address,
           COALESCE(NULLIF(cl.area, ''), c.area) as customer_area,
           COALESCE(NULLIF(cl.landmark, ''), c.landmark) as customer_landmark,
           COALESCE(NULLIF(cl.maps_url, ''), c.maps_url) as maps_url,
           COALESCE(cl.lat, c.lat) as lat,
           COALESCE(cl.lng, c.lng) as lng,
           cl.location_code, cl.label as location_label,
           c.owned_bottles, c.plant_bottles_held, c.special_instructions as customer_instructions
    FROM deliveries d
    JOIN customers c ON c.id = d.customer_id
    LEFT JOIN customer_locations cl ON cl.id = d.location_id
    WHERE d.plant_id = ? AND d.rider_id = ? AND (d.scheduled_date >= ? OR d.status IN ('pending', 'assigned', 'out_for_delivery', 'failed'))
    ORDER BY
      CASE d.priority WHEN 'urgent' THEN 0 ELSE 1 END,
      d.scheduled_date ASC,
      CASE d.status WHEN 'out_for_delivery' THEN 0 WHEN 'assigned' THEN 1 WHEN 'pending' THEN 2 WHEN 'failed' THEN 3 ELSE 4 END,
      d.created_at ASC
    LIMIT 200
  `).all(pid, rider.id, monthStart) as Array<Record<string, unknown>>;

  const todayAll = allRiderDeliveries.filter((d) => d.scheduled_date === today);
  const urgent = allRiderDeliveries.filter((d) =>
    d.priority === 'urgent' && ['pending', 'assigned', 'out_for_delivery'].includes(String(d.status))
  );
  const todayScheduled = todayAll.filter((d) =>
    ['pending', 'assigned', 'out_for_delivery'].includes(String(d.status))
  );
  const dailyRegular = allRiderDeliveries.filter((d) =>
    (d.schedule_type === 'daily' || d.delivery_type === 'daily') && ['pending', 'assigned', 'out_for_delivery'].includes(String(d.status))
  );
  const weeklyScheduled = allRiderDeliveries.filter((d) =>
    (d.schedule_type === 'weekly' || d.delivery_type === 'weekly') && ['pending', 'assigned', 'out_for_delivery'].includes(String(d.status))
  );
  const pending = allRiderDeliveries.filter((d) =>
    ['pending', 'failed'].includes(String(d.status))
  );
  const completed = db.prepare(`
    SELECT d.id, d.order_no, d.scheduled_date, d.delivered_water_qty, d.delivered_bottle_qty, d.returned_empty_qty,
           d.collected_amount, d.payment_method, d.status, d.completed_at, d.proof_note,
           c.name as customer_name, COALESCE(NULLIF(c.short_name, ''), c.name) as short_name, cl.location_code
    FROM deliveries d
    JOIN customers c ON c.id = d.customer_id
    LEFT JOIN customer_locations cl ON cl.id = d.location_id
    WHERE d.plant_id = ? AND d.rider_id = ? AND d.status IN ('delivered', 'partially_delivered')
    ORDER BY d.updated_at DESC
    LIMIT 40
  `).all(pid, rider.id);

  const upcomingDeliveries = allRiderDeliveries.filter((d) => String(d.scheduled_date) > today);

  const summary = db.prepare(`
    SELECT
      COUNT(*) as assigned,
      SUM(CASE WHEN status IN ('delivered', 'partially_delivered') THEN 1 ELSE 0 END) as completed,
      SUM(CASE WHEN status IN ('pending', 'assigned', 'out_for_delivery') THEN 1 ELSE 0 END) as pending,
      SUM(CASE WHEN status = 'failed' THEN 1 ELSE 0 END) as failed,
      SUM(CASE WHEN status = 'partially_delivered' THEN 1 ELSE 0 END) as partially_delivered,
      SUM(CASE WHEN status = 'cancelled' THEN 1 ELSE 0 END) as cancelled,
      COALESCE(SUM(requested_water_qty + requested_bottle_qty), 0) as bottles_assigned,
      COALESCE(SUM(delivered_water_qty + delivered_bottle_qty), 0) as bottles_delivered,
      COALESCE(SUM(returned_empty_qty), 0) as empties_collected,
      COALESCE(SUM(collected_amount), 0) as cash_collected,
      COALESCE(SUM(MAX(0, total_amount - collected_amount)), 0) as cash_outstanding,
      COALESCE(SUM(MAX(0, requested_water_qty - delivered_water_qty)), 0) as remaining_bottles
    FROM deliveries WHERE plant_id = ? AND rider_id = ? AND scheduled_date = ?
  `).get(pid, rider.id, today);

  const monthStats = db.prepare(`
    SELECT
      COUNT(*) as total_assigned,
      SUM(CASE WHEN status IN ('delivered', 'partially_delivered') THEN 1 ELSE 0 END) as completed,
      COALESCE(SUM(collected_amount), 0) as cash_collected
    FROM deliveries WHERE plant_id = ? AND rider_id = ? AND scheduled_date >= ?
  `).get(pid, rider.id, monthStart) as { total_assigned: number; completed: number; cash_collected: number };

  const salaryPaidMonth = db.prepare(`
    SELECT COALESCE(SUM(amount), 0) as total FROM salary_payments
    WHERE plant_id = ? AND rider_id = ? AND payment_date >= ?
  `).get(pid, rider.id, monthStart) as { total: number };

  const totalMonth = Number(monthStats.total_assigned || 0);
  const completedMonth = Number(monthStats.completed || 0);
  const completionRatePct = totalMonth > 0 ? Math.round((completedMonth / totalMonth) * 100) : 0;

  res.json({
    rider,
    deliveries: todayAll,
    sections: {
      urgent,
      todayScheduled,
      dailyRegular,
      weeklyScheduled,
      pending,
      completed,
    },
    upcomingDeliveries,
    recentCompleted: completed,
    summary,
    monthSummary: {
      totalAssigned: totalMonth,
      completed: completedMonth,
      cashCollected: Number(monthStats.cash_collected || 0),
      salaryPaid: Number(salaryPaidMonth.total || 0),
      baseSalary: Number(rider.salary || 0),
      completionRatePct,
    },
    date: today,
  });
});

// Rider Reconciliations
plantRouter.get('/reconciliations', requirePermission('manage_riders'), (req, res) => {
  const pid = req.plantId!;
  res.json(db.prepare(`
    SELECT rc.*, r.name as rider_name, r.area
    FROM rider_reconciliations rc
    JOIN riders r ON r.id = rc.rider_id
    WHERE rc.plant_id = ?
    ORDER BY rc.recon_date DESC, rc.created_at DESC LIMIT 100
  `).all(pid));
});

plantRouter.post('/reconciliations', requirePermission('manage_riders'), (req, res) => {
  const parsed = z.object({
    rider_id: z.string().min(1),
    recon_date: z.string().optional(),
    issued_filled: z.number().int().min(0),
    delivered_qty: z.number().int().min(0),
    returned_empty: z.number().int().min(0),
    cash_expected: z.number().min(0),
    cash_collected: z.number().min(0),
    notes: z.string().max(400).optional().default(''),
  }).safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid reconciliation data' });
    return;
  }
  const d = parsed.data;
  const pid = req.plantId!;
  const rider = db.prepare('SELECT id, name FROM riders WHERE id = ? AND plant_id = ?').get(d.rider_id, pid) as { id: string; name: string } | undefined;
  if (!rider) {
    res.status(404).json({ error: 'Rider not found' });
    return;
  }

  const remainingFilled = Math.max(0, d.issued_filled - d.delivered_qty);
  const withCustomers = Math.max(0, d.delivered_qty - d.returned_empty);
  const cashOutstanding = Math.max(0, d.cash_expected - d.cash_collected);
  const rDate = d.recon_date && /^\d{4}-\d{2}-\d{2}$/.test(d.recon_date) ? d.recon_date : todayISO();
  const id = newId('rcn');
  const now = new Date().toISOString();

  withTransaction(() => {
    db.prepare(`
      INSERT INTO rider_reconciliations (id, plant_id, rider_id, recon_date, issued_filled, delivered_qty, returned_empty, remaining_filled, with_customers, cash_expected, cash_collected, cash_outstanding, notes, created_by, created_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `).run(id, pid, d.rider_id, rDate, d.issued_filled, d.delivered_qty, d.returned_empty, remainingFilled, withCustomers, d.cash_expected, d.cash_collected, cashOutstanding, d.notes, req.user!.id, now);

    if (d.returned_empty > 0) {
      db.prepare(`UPDATE inventory SET empty_plant_bottles = empty_plant_bottles + ?, updated_at = ? WHERE plant_id = ?`).run(d.returned_empty, now, pid);
      db.prepare(`
        INSERT INTO bottle_transactions (id, plant_id, tx_type, quantity, direction, rider_id, notes, created_by, tx_date, created_at)
        VALUES (?, ?, 'return_empty_rider', ?, 'in', ?, ?, ?, ?, ?)
      `).run(newId('btx'), pid, d.returned_empty, d.rider_id, `Rider reconciliation (${rider.name})`, req.user!.id, rDate, now);
    }
  });

  logAudit({ plantId: pid, actor: req.user!, action: 'rider.reconciled', entityType: 'reconciliation', entityId: id, details: { rider: rider.name, withCustomers, cashOutstanding }, ip: req.ip });
  res.status(201).json({ id, remainingFilled, withCustomers, cashOutstanding });
});

// ─────────────────────────────────────────────────────────────────────────────
// DELIVERY SCHEDULES (Idempotent Recurring Delivery Engine)
// ─────────────────────────────────────────────────────────────────────────────
function scheduleMatchesDate(sched: Record<string, unknown>, targetDate: string): boolean {
  if (sched.status !== 'active') return false;
  const start = String(sched.start_date || '');
  const end = sched.end_date ? String(sched.end_date) : '';
  if (start && targetDate < start) return false;
  if (end && targetDate > end) return false;

  const freq = String(sched.frequency || 'daily');
  const dt = new Date(`${targetDate}T12:00:00Z`);
  const dayOfWeek = dt.getUTCDay(); // 0=Sun..6=Sat

  if (freq === 'one_time') return targetDate === start;
  if (freq === 'daily') return true;
  if (freq === 'weekly') {
    const startDt = new Date(`${start}T12:00:00Z`);
    return startDt.getUTCDay() === dayOfWeek;
  }
  if (freq === 'selected_weekdays') {
    try {
      const arr = JSON.parse(String(sched.weekdays_json || '[]')) as number[];
      return Array.isArray(arr) && arr.includes(dayOfWeek);
    } catch { return false; }
  }
  if (freq === 'specific_dates') {
    try {
      const arr = JSON.parse(String(sched.specific_dates_json || '[]')) as string[];
      return Array.isArray(arr) && arr.includes(targetDate);
    } catch { return false; }
  }
  if (freq === 'custom') {
    const interval = Math.max(1, Number(sched.interval_days || 1));
    const startMs = new Date(`${start}T12:00:00Z`).getTime();
    const targetMs = dt.getTime();
    const diffDays = Math.round((targetMs - startMs) / 86_400_000);
    return diffDays >= 0 && diffDays % interval === 0;
  }
  return false;
}

plantRouter.get('/schedules', requirePermission('manage_deliveries'), (req, res) => {
  const pid = req.plantId!;
  const status = String(req.query.status || '').trim();
  let sql = `
    SELECT ds.*, c.name as customer_name, COALESCE(NULLIF(c.short_name, ''), c.name) as short_name,
           c.customer_code, r.name as rider_name, cl.location_code, cl.label as location_label, cl.area
    FROM delivery_schedules ds
    JOIN customers c ON c.id = ds.customer_id
    LEFT JOIN riders r ON r.id = ds.rider_id
    LEFT JOIN customer_locations cl ON cl.id = ds.location_id
    WHERE ds.plant_id = ?
  `;
  const params: string[] = [pid];
  if (status) {
    sql += ` AND ds.status = ?`;
    params.push(status);
  }
  sql += ` ORDER BY ds.created_at DESC`;
  res.json(db.prepare(sql).all(...params));
});

const scheduleSchema = z.object({
  customer_id: z.string().min(1),
  location_id: z.string().nullable().optional(),
  rider_id: z.string().nullable().optional(),
  frequency: z.enum(['one_time', 'daily', 'weekly', 'selected_weekdays', 'specific_dates', 'custom']).default('daily'),
  weekdays: z.array(z.number().int().min(0).max(6)).optional().default([]),
  specific_dates: z.array(z.string().regex(/^\d{4}-\d{2}-\d{2}$/)).optional().default([]),
  interval_days: z.number().int().min(1).max(90).optional().default(1),
  start_date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
  end_date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).nullable().optional(),
  preferred_time: z.string().max(40).optional().default(''),
  water_qty: z.number().int().min(0).default(1),
  bottle_qty: z.number().int().min(0).default(0),
  priority: z.enum(['normal', 'urgent']).optional().default('normal'),
  delivery_type: z.string().max(40).optional(),
  bottle_requirement: z.string().max(60).optional().default('refill'),
  instructions: z.string().max(400).optional().default(''),
});

plantRouter.post('/schedules', requirePermission('manage_deliveries'), (req, res) => {
  const parsed = scheduleSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid schedule details' });
    return;
  }
  const d = parsed.data;
  const pid = req.plantId!;
  const cust = db.prepare('SELECT id, assigned_rider_id FROM customers WHERE id = ? AND plant_id = ?').get(d.customer_id, pid) as { id: string; assigned_rider_id: string | null } | undefined;
  if (!cust) {
    res.status(404).json({ error: 'Customer not found' });
    return;
  }
  let locId = d.location_id || null;
  if (!locId) {
    const primaryLoc = db.prepare('SELECT id FROM customer_locations WHERE customer_id = ? AND plant_id = ? ORDER BY is_primary DESC LIMIT 1').get(cust.id, pid) as { id: string } | undefined;
    locId = primaryLoc?.id || null;
  }
  const riderId = d.rider_id !== undefined ? (d.rider_id || null) : cust.assigned_rider_id;
  if (riderId) {
    const r = db.prepare('SELECT id, status FROM riders WHERE id = ? AND plant_id = ?').get(riderId, pid) as { id: string; status: string } | undefined;
    if (!r || r.status !== 'active') {
      res.status(400).json({ error: 'Select an active rider for this schedule.' });
      return;
    }
  }
  const id = newId('sch');
  const now = new Date().toISOString();
  const delivType = d.delivery_type || (d.frequency === 'weekly' ? 'weekly' : d.frequency === 'daily' ? 'daily' : d.frequency === 'one_time' ? 'one_time' : 'custom');

  db.prepare(`
    INSERT INTO delivery_schedules (
      id, plant_id, customer_id, location_id, rider_id, frequency, weekdays_json, specific_dates_json,
      interval_days, start_date, end_date, preferred_time, water_qty, bottle_qty, priority,
      delivery_type, bottle_requirement, instructions, status, created_by, created_at, updated_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'active', ?, ?, ?)
  `).run(
    id, pid, cust.id, locId, riderId, d.frequency,
    JSON.stringify(d.weekdays || []), JSON.stringify(d.specific_dates || []),
    d.interval_days, d.start_date || todayISO(), d.end_date || null,
    d.preferred_time, d.water_qty, d.bottle_qty, d.priority, delivType,
    d.bottle_requirement, d.instructions, req.user!.id, now, now
  );
  logAudit({ plantId: pid, actor: req.user!, action: 'schedule.created', entityType: 'schedule', entityId: id, ip: req.ip });
  res.status(201).json(db.prepare('SELECT * FROM delivery_schedules WHERE id = ? AND plant_id = ?').get(id, pid));
});

plantRouter.patch('/schedules/:id/status', requirePermission('manage_deliveries'), (req, res) => {
  const parsed = z.object({ status: z.enum(['active', 'paused', 'cancelled']) }).safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid schedule status' });
    return;
  }
  const pid = req.plantId!;
  const info = db.prepare(`UPDATE delivery_schedules SET status = ?, updated_at = ? WHERE id = ? AND plant_id = ?`).run(
    parsed.data.status, new Date().toISOString(), req.params.id, pid
  );
  if (info.changes === 0) {
    res.status(404).json({ error: 'Schedule not found' });
    return;
  }
  res.json(db.prepare('SELECT * FROM delivery_schedules WHERE id = ? AND plant_id = ?').get(req.params.id, pid));
});

// Idempotent delivery generator — running multiple times for the same date NEVER creates duplicates!
plantRouter.post('/schedules/generate', requirePermission('manage_deliveries'), (req, res) => {
  const pid = req.plantId!;
  const rawDate = String(req.body?.date || todayISO());
  const targetDate = /^\d{4}-\d{2}-\d{2}$/.test(rawDate) ? rawDate : todayISO();
  const plant = db.prepare('SELECT water_price, bottle_price, delivery_charge FROM plants WHERE id = ?').get(pid) as {
    water_price: number; bottle_price: number; delivery_charge: number;
  };
  const schedules = db.prepare(`SELECT * FROM delivery_schedules WHERE plant_id = ? AND status = 'active'`).all(pid) as Array<Record<string, unknown>>;

  let createdCount = 0;
  let skippedCount = 0;
  const now = new Date().toISOString();

  withTransaction(() => {
    for (const sched of schedules) {
      if (!scheduleMatchesDate(sched, targetDate)) continue;
      const existing = db.prepare(`
        SELECT id FROM deliveries WHERE plant_id = ? AND schedule_id = ? AND scheduled_date = ?
      `).get(pid, String(sched.id), targetDate);
      if (existing) {
        skippedCount += 1;
        continue;
      }
      const waterQty = Number(sched.water_qty || 0);
      const bottleQty = Number(sched.bottle_qty || 0);
      const waterAmt = waterQty * Number(plant.water_price);
      const bottleAmt = bottleQty * Number(plant.bottle_price);
      const fee = Number(plant.delivery_charge || 0);
      const total = waterAmt + bottleAmt + fee;
      const riderId = sched.rider_id ? String(sched.rider_id) : null;
      const status = riderId ? 'assigned' : 'pending';
      const delId = newId('del');
      const orderNo = nextOrderNo(pid);
      const schedType = ['one_time', 'daily', 'weekly', 'custom'].includes(String(sched.frequency)) ? String(sched.frequency) : 'custom';

      db.prepare(`
        INSERT INTO deliveries (
          id, plant_id, order_no, customer_id, location_id, schedule_id, rider_id,
          schedule_type, delivery_type, priority, scheduled_date, scheduled_time,
          requested_water_qty, requested_bottle_qty, water_unit_price, bottle_unit_price,
          water_amount, bottle_amount, delivery_charge, total_amount, bottle_requirement,
          special_instructions, status, notes, created_by, created_at, updated_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      `).run(
        delId, pid, orderNo, String(sched.customer_id), sched.location_id ? String(sched.location_id) : null, String(sched.id), riderId,
        schedType, String(sched.delivery_type || schedType), String(sched.priority || 'normal'),
        targetDate, String(sched.preferred_time || ''),
        waterQty, bottleQty, Number(plant.water_price), Number(plant.bottle_price),
        waterAmt, bottleAmt, fee, total, String(sched.bottle_requirement || 'refill'),
        String(sched.instructions || ''), status, `Auto-generated from schedule (${schedType})`, req.user!.id, now, now
      );
      db.prepare(`
        INSERT INTO delivery_status_history (id, plant_id, delivery_id, previous_status, new_status, reason, notes, changed_by, changed_by_name, created_at)
        VALUES (?, ?, ?, NULL, ?, 'Scheduled generation', ?, ?, ?, ?)
      `).run(newId('dsh'), pid, delId, status, `Generated from schedule ${String(sched.id)}`, req.user!.id, req.user!.name, now);
      createdCount += 1;
    }
  });

  res.json({ ok: true, date: targetDate, created: createdCount, skippedDuplicates: skippedCount });
});

plantRouter.get('/deliveries', requirePermission('manage_deliveries'), (req, res) => {
  const pid = req.plantId!;
  const status = String(req.query.status || '').trim();
  const date = String(req.query.date || '').trim();
  const riderId = String(req.query.rider_id || '').trim();
  const customerId = String(req.query.customer_id || '').trim();
  const priority = String(req.query.priority || '').trim();
  const deliveryType = String(req.query.delivery_type || '').trim();
  const area = String(req.query.area || '').trim();
  const search = String(req.query.search || '').trim();

  let sql = `
    SELECT d.*,
           c.name as customer_name, COALESCE(NULLIF(c.short_name, ''), c.name) as short_name,
           c.customer_code, c.phone as customer_phone, c.whatsapp as customer_whatsapp,
           COALESCE(NULLIF(cl.address, ''), c.address) as customer_address,
           COALESCE(NULLIF(cl.area, ''), c.area) as customer_area,
           COALESCE(NULLIF(cl.maps_url, ''), c.maps_url) as maps_url,
           COALESCE(cl.lat, c.lat) as lat,
           COALESCE(cl.lng, c.lng) as lng,
           cl.location_code, cl.label as location_label,
           c.owned_bottles, c.plant_bottles_held,
           r.name as rider_name
    FROM deliveries d
    JOIN customers c ON c.id = d.customer_id
    LEFT JOIN customer_locations cl ON cl.id = d.location_id
    LEFT JOIN riders r ON r.id = d.rider_id
    WHERE d.plant_id = ?
  `;
  const params: string[] = [pid];
  if (req.user!.role === 'rider') {
    const rider = db.prepare('SELECT id FROM riders WHERE user_id = ? AND plant_id = ?').get(req.user!.id, pid) as { id: string } | undefined;
    if (!rider) {
      res.json([]);
      return;
    }
    sql += ` AND d.rider_id = ?`;
    params.push(rider.id);
  }
  if (status) { sql += ` AND d.status = ?`; params.push(status); }
  if (date && /^\d{4}-\d{2}-\d{2}$/.test(date)) { sql += ` AND d.scheduled_date = ?`; params.push(date); }
  if (riderId) { sql += ` AND d.rider_id = ?`; params.push(riderId); }
  if (customerId) { sql += ` AND d.customer_id = ?`; params.push(customerId); }
  if (priority) { sql += ` AND d.priority = ?`; params.push(priority); }
  if (deliveryType) { sql += ` AND d.delivery_type = ?`; params.push(deliveryType); }
  if (area) { sql += ` AND (cl.area LIKE ? OR c.area LIKE ?)`; params.push(`%${area}%`, `%${area}%`); }
  if (search) {
    const like = `%${search}%`;
    sql += ` AND (d.order_no LIKE ? OR c.name LIKE ? OR c.short_name LIKE ? OR c.phone LIKE ? OR c.customer_code LIKE ?)`;
    params.push(like, like, like, like, like);
  }
  sql += ` ORDER BY CASE d.priority WHEN 'urgent' THEN 0 ELSE 1 END, d.scheduled_date DESC, d.created_at DESC LIMIT 300`;
  res.json(db.prepare(sql).all(...params));
});

plantRouter.post('/deliveries', requirePermission('manage_deliveries'), (req, res) => {
  const parsed = z.object({
    customer_id: z.string().min(1),
    location_id: z.string().nullable().optional(),
    rider_id: z.string().nullable().optional(),
    schedule_type: z.enum(['one_time', 'daily', 'weekly', 'custom']).default('one_time'),
    delivery_type: z.string().max(40).optional(),
    priority: z.enum(['normal', 'urgent']).optional().default('normal'),
    scheduled_date: z.string().optional(),
    scheduled_time: z.string().max(40).optional().default(''),
    requested_water_qty: z.number().int().min(0).default(1),
    requested_bottle_qty: z.number().int().min(0).default(0),
    delivery_charge: z.number().min(0).optional(),
    bottle_requirement: z.string().max(60).optional().default('refill'),
    special_instructions: z.string().max(400).optional().default(''),
    notes: z.string().max(400).optional().default(''),
  }).safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid delivery order' });
    return;
  }
  const d = parsed.data;
  const pid = req.plantId!;
  if (d.requested_water_qty === 0 && d.requested_bottle_qty === 0) {
    res.status(400).json({ error: 'Specify at least 1 water refill or new bottle.' });
    return;
  }
  const customer = db.prepare('SELECT id, name, assigned_rider_id, special_instructions FROM customers WHERE id = ? AND plant_id = ?').get(d.customer_id, pid) as {
    id: string; name: string; assigned_rider_id: string | null; special_instructions: string;
  } | undefined;
  if (!customer) {
    res.status(404).json({ error: 'Customer not found' });
    return;
  }
  let locId = d.location_id || null;
  if (!locId) {
    const primaryLoc = db.prepare('SELECT id FROM customer_locations WHERE customer_id = ? AND plant_id = ? ORDER BY is_primary DESC LIMIT 1').get(customer.id, pid) as { id: string } | undefined;
    locId = primaryLoc?.id || null;
  }
  const plant = db.prepare('SELECT water_price, bottle_price, delivery_charge FROM plants WHERE id = ?').get(pid) as {
    water_price: number; bottle_price: number; delivery_charge: number;
  };
  const riderId = d.rider_id !== undefined ? (d.rider_id || null) : customer.assigned_rider_id;
  if (riderId) {
    const rider = db.prepare('SELECT id, status FROM riders WHERE id = ? AND plant_id = ?').get(riderId, pid) as { id: string; status: string } | undefined;
    if (!rider) {
      res.status(400).json({ error: 'Selected rider not found' });
      return;
    }
    if (rider.status !== 'active') {
      res.status(400).json({ error: 'Inactive riders cannot receive new delivery assignments.' });
      return;
    }
  }

  const waterAmount = d.requested_water_qty * Number(plant.water_price);
  const bottleAmount = d.requested_bottle_qty * Number(plant.bottle_price);
  const deliveryFee = d.delivery_charge ?? Number(plant.delivery_charge || 0);
  const totalAmount = waterAmount + bottleAmount + deliveryFee;
  const scheduledDate = d.scheduled_date && /^\d{4}-\d{2}-\d{2}$/.test(d.scheduled_date) ? d.scheduled_date : todayISO();
  const orderNo = nextOrderNo(pid);
  const id = newId('del');
  const status = riderId ? 'assigned' : 'pending';
  const now = new Date().toISOString();
  const delivType = d.delivery_type || (d.priority === 'urgent' ? 'urgent' : d.schedule_type);

  withTransaction(() => {
    db.prepare(`
      INSERT INTO deliveries (
        id, plant_id, order_no, customer_id, location_id, rider_id, schedule_type, delivery_type,
        priority, scheduled_date, scheduled_time, requested_water_qty, requested_bottle_qty,
        water_unit_price, bottle_unit_price, water_amount, bottle_amount, delivery_charge, total_amount,
        bottle_requirement, special_instructions, status, notes, created_by, created_at, updated_at
      )
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `).run(
      id, pid, orderNo, customer.id, locId, riderId, d.schedule_type, delivType,
      d.priority, scheduledDate, d.scheduled_time, d.requested_water_qty, d.requested_bottle_qty,
      Number(plant.water_price), Number(plant.bottle_price), waterAmount, bottleAmount, deliveryFee, totalAmount,
      d.bottle_requirement, d.special_instructions || customer.special_instructions || '', status, d.notes, req.user!.id, now, now
    );
    db.prepare(`
      INSERT INTO delivery_status_history (id, plant_id, delivery_id, previous_status, new_status, reason, notes, changed_by, changed_by_name, created_at)
      VALUES (?, ?, ?, NULL, ?, 'Created', ?, ?, ?, ?)
    `).run(newId('dsh'), pid, id, status, d.notes, req.user!.id, req.user!.name, now);
  });

  createNotification({ plantId: pid, title: d.priority === 'urgent' ? 'Urgent Delivery Order' : 'New Delivery Order', message: `${orderNo} created for ${customer.name} (${d.requested_water_qty} refills, ${d.requested_bottle_qty} new bottles).`, type: d.priority === 'urgent' ? 'warning' : 'info' });
  logAudit({ plantId: pid, actor: req.user!, action: 'delivery.created', entityType: 'delivery', entityId: id, details: { orderNo, customer: customer.name, priority: d.priority }, ip: req.ip });
  res.status(201).json(db.prepare('SELECT * FROM deliveries WHERE id = ? AND plant_id = ?').get(id, pid));
});

plantRouter.get('/deliveries/:id/history', requirePermission('manage_deliveries'), (req, res) => {
  const pid = req.plantId!;
  res.json(db.prepare(`
    SELECT * FROM delivery_status_history WHERE plant_id = ? AND delivery_id = ? ORDER BY created_at DESC
  `).all(pid, req.params.id));
});

plantRouter.patch('/deliveries/:id/status', requirePermission('manage_deliveries'), (req, res) => {
  const parsed = z.object({
    status: z.enum(['pending', 'assigned', 'out_for_delivery', 'delivered', 'partially_delivered', 'failed', 'cancelled']),
    rider_id: z.string().nullable().optional(),
    scheduled_date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
    delivered_water_qty: z.number().int().min(0).optional(),
    delivered_bottle_qty: z.number().int().min(0).optional(),
    returned_empty_qty: z.number().int().min(0).optional(),
    collected_amount: z.number().min(0).optional(),
    payment_method: z.enum(['cash', 'bank_transfer', 'jazzcash', 'easypaisa', 'credit']).optional(),
    failure_reason: z.string().max(240).optional(),
    issue_notes: z.string().max(400).optional(),
    proof_note: z.string().max(300).optional(),
    proof_photo: z.string().max(360_000).optional(),
    notes: z.string().max(400).optional(),
  }).safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid status update' });
    return;
  }
  const d = parsed.data;
  if (d.proof_photo && !isSafeImageInput(d.proof_photo)) {
    res.status(400).json({ error: 'Proof photo must be a valid image or HTTPS URL (max 250KB).' });
    return;
  }
  const pid = req.plantId!;
  const order = db.prepare(`
    SELECT dl.*, c.name as customer_name FROM deliveries dl JOIN customers c ON c.id = dl.customer_id
    WHERE dl.id = ? AND dl.plant_id = ?
  `).get(req.params.id, pid) as Record<string, unknown> | undefined;
  if (!order) {
    res.status(404).json({ error: 'Delivery order not found' });
    return;
  }

  // Riders may only update their own assigned orders
  if (req.user!.role === 'rider') {
    const rider = db.prepare('SELECT id FROM riders WHERE user_id = ? AND plant_id = ?').get(req.user!.id, pid) as { id: string } | undefined;
    if (!rider || rider.id !== order.rider_id) {
      res.status(403).json({ error: 'You can only update orders assigned to you.' });
      return;
    }
  }

  // Require reason when marking failed or returning back to pending from active dispatch
  const prevStatus = String(order.status || 'pending');
  if (d.status === 'failed' && !(d.failure_reason && d.failure_reason.trim().length >= 2)) {
    res.status(400).json({ error: 'Please select or enter a reason for the failed delivery.' });
    return;
  }
  if (d.status === 'pending' && ['assigned', 'out_for_delivery', 'failed'].includes(prevStatus) && !d.scheduled_date && !(d.failure_reason && d.failure_reason.trim().length >= 2) && !(d.notes && d.notes.trim().length >= 2)) {
    res.status(400).json({ error: 'Please provide a reason when marking a delivery as pending.' });
    return;
  }

  if (d.rider_id && d.rider_id !== order.rider_id) {
    const newRider = db.prepare('SELECT id, status FROM riders WHERE id = ? AND plant_id = ?').get(d.rider_id, pid) as { id: string; status: string } | undefined;
    if (!newRider || newRider.status !== 'active') {
      res.status(400).json({ error: 'Only active riders can be assigned to deliveries.' });
      return;
    }
  }

  const plant = db.prepare('SELECT water_price, bottle_price FROM plants WHERE id = ?').get(pid) as { water_price: number; bottle_price: number };
  // Use snapshotted unit prices captured when the order was created!
  const waterUnitPrice = order.water_unit_price !== null && order.water_unit_price !== undefined ? Number(order.water_unit_price) : Number(plant.water_price);
  const bottleUnitPrice = order.bottle_unit_price !== null && order.bottle_unit_price !== undefined ? Number(order.bottle_unit_price) : Number(plant.bottle_price);
  const now = new Date().toISOString();
  const today = todayISO();

  withTransaction(() => {
    const riderId = d.rider_id !== undefined ? (d.rider_id || null) : (order.rider_id as string | null);
    const nextDate = d.scheduled_date || String(order.scheduled_date);
    const delivWater = d.delivered_water_qty ?? (d.status === 'delivered' ? Number(order.requested_water_qty) : Number(order.delivered_water_qty || 0));
    const delivBottle = d.delivered_bottle_qty ?? (d.status === 'delivered' ? Number(order.requested_bottle_qty) : Number(order.delivered_bottle_qty || 0));
    const retEmpty = d.returned_empty_qty ?? Number(order.returned_empty_qty || 0);
    const undelivered = Math.max(0, (Number(order.requested_water_qty) + Number(order.requested_bottle_qty)) - (delivWater + delivBottle));

    const waterAmount = delivWater * waterUnitPrice;
    const bottleAmount = delivBottle * bottleUnitPrice;
    const fee = Number(order.delivery_charge || 0);
    const computedTotal = d.status === 'delivered' || d.status === 'partially_delivered' ? (waterAmount + bottleAmount + fee) : Number(order.total_amount);
    const collected = d.collected_amount ?? Number(order.collected_amount || 0);
    const method = d.payment_method || String(order.payment_method || 'cash');
    const completedAt = (d.status === 'delivered' || d.status === 'partially_delivered') ? (order.completed_at ? String(order.completed_at) : now) : null;

    let saleId = order.sale_id as string | null;

    // Auto-record real Sale + Inventory + Customer Ledger once when completed/partially delivered
    if ((d.status === 'delivered' || d.status === 'partially_delivered') && !saleId && (delivWater > 0 || delivBottle > 0)) {
      saleId = newId('sal');
      const invNo = nextInvoiceNo(pid);
      const paid = Math.min(computedTotal, Math.max(0, collected));
      const due = Math.max(0, computedTotal - paid);
      const payStatus = due === 0 ? 'paid' : paid > 0 ? 'partial' : 'credit';

      db.prepare(`
        INSERT INTO sales (
          id, plant_id, invoice_no, customer_id, customer_name, channel, sale_source, rider_id,
          water_qty, water_unit_price, water_amount, bottle_qty, bottle_unit_price, bottle_amount,
          delivery_charge, discount_amount, total_amount, paid_amount, due_amount, payment_method,
          payment_status, status, notes, created_by, sale_date, created_at, updated_at
        )
        VALUES (?, ?, ?, ?, ?, 'delivery', 'home_delivery', ?, ?, ?, ?, ?, ?, ?, ?, 0, ?, ?, ?, ?, ?, 'completed', ?, ?, ?, ?, ?)
      `).run(
        saleId, pid, invNo, String(order.customer_id), String(order.customer_name), riderId,
        delivWater, waterUnitPrice, waterAmount,
        delivBottle, bottleUnitPrice, bottleAmount,
        fee, computedTotal, paid, due, method, payStatus, `Delivery ${String(order.order_no)}`, req.user!.id, today, now, now
      );

      if (delivBottle > 0) {
        db.prepare(`UPDATE inventory SET new_bottle_stock = MAX(0, new_bottle_stock - ?), sold_bottles = sold_bottles + ?, updated_at = ? WHERE plant_id = ?`).run(delivBottle, delivBottle, now, pid);
        db.prepare(`INSERT INTO bottle_transactions (id, plant_id, tx_type, quantity, direction, customer_id, rider_id, sale_id, delivery_id, notes, created_by, tx_date, created_at) VALUES (?, ?, 'sale_new', ?, 'out', ?, ?, ?, ?, ?, ?, ?, ?)`)
          .run(newId('btx'), pid, delivBottle, String(order.customer_id), riderId, saleId, String(order.id), `Delivered ${String(order.order_no)}`, req.user!.id, today, now);
      }
      if (delivWater > 0) {
        db.prepare(`UPDATE inventory SET filled_bottles = MAX(0, filled_bottles - ?), updated_at = ? WHERE plant_id = ?`).run(delivWater, now, pid);
      }
      if (retEmpty > 0) {
        db.prepare(`UPDATE inventory SET empty_plant_bottles = empty_plant_bottles + ?, updated_at = ? WHERE plant_id = ?`).run(retEmpty, now, pid);
        db.prepare(`INSERT INTO bottle_transactions (id, plant_id, tx_type, quantity, direction, customer_id, rider_id, delivery_id, notes, created_by, tx_date, created_at) VALUES (?, ?, 'delivery_return_empty', ?, 'in', ?, ?, ?, ?, ?, ?, ?)`)
          .run(newId('btx'), pid, retEmpty, String(order.customer_id), riderId, String(order.id), `Returned empties on ${String(order.order_no)}`, req.user!.id, today, now);
      }

      db.prepare(`
        UPDATE customers SET
          owned_bottles = owned_bottles + ?,
          total_water_purchased = total_water_purchased + ?,
          total_bottles_purchased = total_bottles_purchased + ?,
          total_payments = total_payments + ?,
          outstanding_balance = outstanding_balance + ?,
          updated_at = ?
        WHERE id = ? AND plant_id = ?
      `).run(delivBottle, delivWater, delivBottle, paid, due, now, String(order.customer_id), pid);

      if (paid > 0) {
        db.prepare(`INSERT INTO payments (id, plant_id, party_type, party_id, party_name, sale_id, amount, direction, method, payment_date, notes, created_by, created_at) VALUES (?, ?, 'customer', ?, ?, ?, ?, 'in', ?, ?, ?, ?, ?)`)
          .run(newId('pay'), pid, String(order.customer_id), String(order.customer_name), saleId, paid, method, today, `Delivery ${String(order.order_no)}`, req.user!.id, now);
        recordLedgerEntry({ plantId: pid, entryDate: today, account: method === 'cash' ? 'cash' : 'bank', debit: paid, credit: 0, description: `Delivery ${String(order.order_no)}`, refType: 'sale', refId: saleId });
      }
      if (due > 0) {
        recordLedgerEntry({ plantId: pid, entryDate: today, account: 'receivable', debit: due, credit: 0, description: `Delivery balance ${String(order.order_no)}`, refType: 'sale', refId: saleId });
      }
      if (waterAmount > 0) recordLedgerEntry({ plantId: pid, entryDate: today, account: 'revenue_water', debit: 0, credit: waterAmount, description: `Delivery water ${String(order.order_no)}`, refType: 'sale', refId: saleId });
      if (bottleAmount > 0) recordLedgerEntry({ plantId: pid, entryDate: today, account: 'revenue_bottle', debit: 0, credit: bottleAmount, description: `Delivery bottle ${String(order.order_no)}`, refType: 'sale', refId: saleId });
    }

    db.prepare(`
      UPDATE deliveries SET
        status = ?, rider_id = ?, scheduled_date = ?, delivered_water_qty = ?, delivered_bottle_qty = ?,
        returned_empty_qty = ?, undelivered_qty = ?, water_amount = ?, bottle_amount = ?, total_amount = ?,
        collected_amount = ?, payment_method = ?, failure_reason = ?, issue_notes = ?, proof_note = ?,
        proof_photo = ?, completed_at = ?, notes = ?, sale_id = ?, updated_at = ?
      WHERE id = ? AND plant_id = ?
    `).run(
      d.status, riderId, nextDate, delivWater, delivBottle,
      retEmpty, undelivered, waterAmount, bottleAmount, computedTotal,
      collected, method, d.failure_reason ?? String(order.failure_reason || ''),
      d.issue_notes ?? String(order.issue_notes || ''), d.proof_note ?? String(order.proof_note || ''),
      d.proof_photo ?? String(order.proof_photo || ''), completedAt,
      d.notes ?? String(order.notes || ''), saleId, now, req.params.id, pid
    );

    db.prepare(`
      INSERT INTO delivery_status_history (id, plant_id, delivery_id, previous_status, new_status, reason, notes, changed_by, changed_by_name, created_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `).run(
      newId('dsh'), pid, String(order.id), prevStatus, d.status,
      d.failure_reason || d.issue_notes || '', d.notes || d.proof_note || '', req.user!.id, req.user!.name, now
    );

    if (d.status === 'failed' || d.issue_notes) {
      createNotification({
        plantId: pid,
        title: d.status === 'failed' ? `Delivery Failed: ${String(order.order_no)}` : `Issue Reported: ${String(order.order_no)}`,
        message: `${String(order.customer_name)} — ${d.failure_reason || d.issue_notes}`,
        type: 'alert',
      });
    }
  });

  logAudit({ plantId: pid, actor: req.user!, action: `delivery.${d.status}`, entityType: 'delivery', entityId: req.params.id, details: { reason: d.failure_reason || '' }, ip: req.ip });
  res.json(db.prepare('SELECT * FROM deliveries WHERE id = ? AND plant_id = ?').get(req.params.id, pid));
});

// ─────────────────────────────────────────────────────────────────────────────
// BOTTLE INVENTORY
// ─────────────────────────────────────────────────────────────────────────────
plantRouter.get('/inventory', requirePermission('manage_inventory'), (req, res) => {
  const pid = req.plantId!;
  const inventory = db.prepare('SELECT * FROM inventory WHERE plant_id = ?').get(pid);
  const customerOwned = db.prepare('SELECT COALESCE(SUM(owned_bottles), 0) as total FROM customers WHERE plant_id = ?').get(pid) as { total: number };
  const transactions = db.prepare(`
    SELECT bt.*, c.name as customer_name, r.name as rider_name
    FROM bottle_transactions bt
    LEFT JOIN customers c ON c.id = bt.customer_id
    LEFT JOIN riders r ON r.id = bt.rider_id
    WHERE bt.plant_id = ?
    ORDER BY bt.created_at DESC LIMIT 100
  `).all(pid);
  res.json({ inventory, customerOwnedBottles: Number(customerOwned.total), transactions });
});

plantRouter.post('/inventory/action', requirePermission('manage_inventory'), (req, res) => {
  const parsed = z.object({
    tx_type: z.enum(['opening', 'purchase_new', 'fill_batch', 'issue_rider', 'return_empty_rider', 'damaged', 'missing', 'adjustment']),
    quantity: z.number().int().positive(),
    rider_id: z.string().nullable().optional(),
    notes: z.string().max(400).optional().default(''),
  }).safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid inventory action' });
    return;
  }
  const d = parsed.data;
  const pid = req.plantId!;
  const now = new Date().toISOString();

  withTransaction(() => {
    let dir: 'in' | 'out' | 'transfer' = 'in';
    if (d.tx_type === 'opening') {
      db.prepare('UPDATE inventory SET opening_stock = opening_stock + ?, empty_plant_bottles = empty_plant_bottles + ?, updated_at = ? WHERE plant_id = ?').run(d.quantity, d.quantity, now, pid);
    } else if (d.tx_type === 'purchase_new') {
      db.prepare('UPDATE inventory SET new_bottle_stock = new_bottle_stock + ?, updated_at = ? WHERE plant_id = ?').run(d.quantity, now, pid);
    } else if (d.tx_type === 'fill_batch') {
      dir = 'transfer';
      db.prepare('UPDATE inventory SET filled_bottles = filled_bottles + ?, empty_plant_bottles = MAX(0, empty_plant_bottles - ?), updated_at = ? WHERE plant_id = ?').run(d.quantity, d.quantity, now, pid);
    } else if (d.tx_type === 'issue_rider') {
      dir = 'out';
      db.prepare('UPDATE inventory SET filled_bottles = MAX(0, filled_bottles - ?), updated_at = ? WHERE plant_id = ?').run(d.quantity, now, pid);
    } else if (d.tx_type === 'return_empty_rider') {
      db.prepare('UPDATE inventory SET empty_plant_bottles = empty_plant_bottles + ?, updated_at = ? WHERE plant_id = ?').run(d.quantity, now, pid);
    } else if (d.tx_type === 'damaged') {
      dir = 'out';
      db.prepare('UPDATE inventory SET damaged_bottles = damaged_bottles + ?, empty_plant_bottles = MAX(0, empty_plant_bottles - ?), updated_at = ? WHERE plant_id = ?').run(d.quantity, d.quantity, now, pid);
    } else if (d.tx_type === 'missing') {
      dir = 'out';
      db.prepare('UPDATE inventory SET missing_bottles = missing_bottles + ?, empty_plant_bottles = MAX(0, empty_plant_bottles - ?), updated_at = ? WHERE plant_id = ?').run(d.quantity, d.quantity, now, pid);
    } else if (d.tx_type === 'adjustment') {
      dir = 'transfer';
      db.prepare('UPDATE inventory SET filled_bottles = filled_bottles + ?, updated_at = ? WHERE plant_id = ?').run(d.quantity, now, pid);
    }

    db.prepare(`
      INSERT INTO bottle_transactions (id, plant_id, tx_type, quantity, direction, rider_id, notes, created_by, tx_date, created_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `).run(newId('btx'), pid, d.tx_type, d.quantity, dir, d.rider_id || null, d.notes, req.user!.id, todayISO(), now);
  });

  logAudit({ plantId: pid, actor: req.user!, action: `inventory.${d.tx_type}`, entityType: 'inventory', entityId: pid, details: { qty: d.quantity }, ip: req.ip });
  res.json({ ok: true });
});

// ─────────────────────────────────────────────────────────────────────────────
// EXPENSES
// ─────────────────────────────────────────────────────────────────────────────
plantRouter.get('/expenses', requirePermission('manage_expenses'), (req, res) => {
  const pid = req.plantId!;
  const { start, end } = resolveDateRange(String(req.query.range || 'this_month'), String(req.query.from || ''), String(req.query.to || ''));
  const category = String(req.query.category || '').trim();
  const status = String(req.query.status || '').trim();
  let sql = `SELECT * FROM expenses WHERE plant_id = ? AND is_deleted = 0 AND expense_date BETWEEN ? AND ?`;
  const params: string[] = [pid, start, end];
  if (category) {
    sql += ` AND category = ?`;
    params.push(category);
  }
  if (status) {
    sql += ` AND status = ?`;
    params.push(status);
  }
  sql += ` ORDER BY expense_date DESC, created_at DESC`;
  const rows = db.prepare(sql).all(...params);
  const fin = computePlantFinancials(pid, start, end);
  res.json({
    rows,
    categories: EXPENSE_CATEGORIES,
    summary: {
      today: fin.expensesSnapshot.today,
      thisMonth: fin.expensesSnapshot.thisMonth,
      thisYear: fin.expensesSnapshot.thisYear,
      paidTotal: fin.expensesSnapshot.paidTotal,
      pendingTotal: fin.expensesSnapshot.pendingTotal,
      byCategory: fin.expensesByCategory,
    },
    range: { start, end },
  });
});

const expenseSchema = z.object({
  title: z.string().trim().min(1).max(120).optional().default(''),
  category: z.string().trim().min(2).max(80),
  amount: z.number().positive(),
  expense_date: z.string().optional(),
  payment_method: z.enum(['cash', 'bank_transfer', 'jazzcash', 'easypaisa']).default('cash'),
  paid_to: z.string().max(120).optional().default(''),
  status: z.enum(['paid', 'pending']).optional().default('paid'),
  reference_no: z.string().max(80).optional().default(''),
  receipt_name: z.string().max(120).optional().default(''),
  receipt_url: z.string().max(360_000).optional().default(''),
  notes: z.string().max(400).optional().default(''),
});

plantRouter.post('/expenses', requirePermission('manage_expenses'), (req, res) => {
  const parsed = expenseSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid expense' });
    return;
  }
  const d = parsed.data;
  if (d.receipt_url && !isSafeImageInput(d.receipt_url)) {
    res.status(400).json({ error: 'Receipt must be a valid image or HTTPS URL (max 250KB).' });
    return;
  }
  const pid = req.plantId!;
  const eDate = d.expense_date && /^\d{4}-\d{2}-\d{2}$/.test(d.expense_date) ? d.expense_date : todayISO();
  const id = newId('exp');
  const now = new Date().toISOString();
  const title = d.title || d.category;

  withTransaction(() => {
    db.prepare(`
      INSERT INTO expenses (
        id, plant_id, title, category, amount, expense_date, payment_method, paid_to,
        status, reference_no, receipt_name, receipt_url, notes, created_by, approved_by,
        source, is_deleted, created_at, updated_at
      )
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'manual', 0, ?, ?)
    `).run(
      id, pid, title, d.category, d.amount, eDate, d.payment_method, d.paid_to,
      d.status, d.reference_no, d.receipt_name, d.receipt_url, d.notes,
      req.user!.id, d.status === 'paid' ? req.user!.id : null, now, now
    );

    if (d.status === 'paid') {
      recordLedgerEntry({ plantId: pid, entryDate: eDate, account: 'expense', debit: d.amount, credit: 0, description: `${title}: ${d.notes || d.paid_to || d.reference_no}`, refType: 'expense', refId: id });
      recordLedgerEntry({ plantId: pid, entryDate: eDate, account: d.payment_method === 'cash' ? 'cash' : 'bank', debit: 0, credit: d.amount, description: `Expense paid (${title})`, refType: 'expense', refId: id });
    }
  });

  logAudit({ plantId: pid, actor: req.user!, action: 'expense.created', entityType: 'expense', entityId: id, details: { title, category: d.category, amount: d.amount, status: d.status }, ip: req.ip });
  res.status(201).json(db.prepare('SELECT * FROM expenses WHERE id = ? AND plant_id = ?').get(id, pid));
});

plantRouter.put('/expenses/:id', requirePermission('manage_expenses'), (req, res) => {
  const parsed = expenseSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid expense' });
    return;
  }
  const d = parsed.data;
  if (d.receipt_url && !isSafeImageInput(d.receipt_url)) {
    res.status(400).json({ error: 'Invalid receipt attachment.' });
    return;
  }
  const pid = req.plantId!;
  const existing = db.prepare(`SELECT status, source FROM expenses WHERE id = ? AND plant_id = ? AND is_deleted = 0`).get(req.params.id, pid) as { status: string; source: string } | undefined;
  if (!existing) {
    res.status(404).json({ error: 'Expense not found' });
    return;
  }
  const now = new Date().toISOString();
  const title = d.title || d.category;
  const eDate = d.expense_date && /^\d{4}-\d{2}-\d{2}$/.test(d.expense_date) ? d.expense_date : todayISO();
  withTransaction(() => {
    db.prepare(`
      UPDATE expenses SET title = ?, category = ?, amount = ?, expense_date = ?, payment_method = ?, paid_to = ?,
        status = ?, reference_no = ?, receipt_name = COALESCE(NULLIF(?, ''), receipt_name),
        receipt_url = COALESCE(NULLIF(?, ''), receipt_url), notes = ?, updated_at = ?
      WHERE id = ? AND plant_id = ? AND is_deleted = 0
    `).run(title, d.category, d.amount, eDate, d.payment_method, d.paid_to, d.status, d.reference_no, d.receipt_name, d.receipt_url, d.notes, now, req.params.id, pid);

    if (existing.status === 'pending' && d.status === 'paid') {
      recordLedgerEntry({ plantId: pid, entryDate: eDate, account: 'expense', debit: d.amount, credit: 0, description: `${title} settled`, refType: 'expense', refId: req.params.id });
      recordLedgerEntry({ plantId: pid, entryDate: eDate, account: d.payment_method === 'cash' ? 'cash' : 'bank', debit: 0, credit: d.amount, description: `Expense paid (${title})`, refType: 'expense', refId: req.params.id });
    }
  });
  logAudit({ plantId: pid, actor: req.user!, action: 'expense.updated', entityType: 'expense', entityId: req.params.id, details: { title, amount: d.amount, status: d.status }, ip: req.ip });
  res.json(db.prepare('SELECT * FROM expenses WHERE id = ? AND plant_id = ?').get(req.params.id, pid));
});

plantRouter.patch('/expenses/:id/mark-paid', requirePermission('manage_expenses'), (req, res) => {
  const pid = req.plantId!;
  const exp = db.prepare(`SELECT * FROM expenses WHERE id = ? AND plant_id = ? AND is_deleted = 0`).get(req.params.id, pid) as Record<string, unknown> | undefined;
  if (!exp) {
    res.status(404).json({ error: 'Expense not found' });
    return;
  }
  if (exp.status === 'paid') {
    res.json(exp);
    return;
  }
  const now = new Date().toISOString();
  const today = todayISO();
  const method = String(req.body?.payment_method || exp.payment_method || 'cash');
  withTransaction(() => {
    db.prepare(`UPDATE expenses SET status = 'paid', payment_method = ?, approved_by = ?, updated_at = ? WHERE id = ? AND plant_id = ?`).run(
      method, req.user!.id, now, String(exp.id), pid
    );
    recordLedgerEntry({ plantId: pid, entryDate: today, account: 'expense', debit: Number(exp.amount), credit: 0, description: `${String(exp.title || exp.category)} paid`, refType: 'expense', refId: String(exp.id) });
    recordLedgerEntry({ plantId: pid, entryDate: today, account: method === 'cash' ? 'cash' : 'bank', debit: 0, credit: Number(exp.amount), description: `Expense paid (${String(exp.title || exp.category)})`, refType: 'expense', refId: String(exp.id) });
  });
  res.json(db.prepare('SELECT * FROM expenses WHERE id = ? AND plant_id = ?').get(req.params.id, pid));
});

plantRouter.delete('/expenses/:id', requirePermission('manage_expenses'), (req, res) => {
  const pid = req.plantId!;
  // Soft delete preserves full financial auditability
  const info = db.prepare(`UPDATE expenses SET is_deleted = 1, updated_at = ? WHERE id = ? AND plant_id = ?`).run(new Date().toISOString(), req.params.id, pid);
  if (info.changes === 0) {
    res.status(404).json({ error: 'Expense not found' });
    return;
  }
  logAudit({ plantId: pid, actor: req.user!, action: 'expense.archived', entityType: 'expense', entityId: req.params.id, ip: req.ip });
  res.json({ ok: true });
});

// Other Income (separate revenue line in centralized P&L)
plantRouter.get('/other-income', requirePermission('manage_accounting'), (req, res) => {
  const pid = req.plantId!;
  const { start, end } = resolveDateRange(String(req.query.range || 'this_month'), String(req.query.from || ''), String(req.query.to || ''));
  res.json(db.prepare(`SELECT * FROM other_income WHERE plant_id = ? AND income_date BETWEEN ? AND ? ORDER BY income_date DESC, created_at DESC`).all(pid, start, end));
});

plantRouter.post('/other-income', requirePermission('manage_accounting'), (req, res) => {
  const parsed = z.object({
    title: z.string().trim().min(2).max(120),
    category: z.string().max(60).optional().default('Other'),
    amount: z.number().positive(),
    income_date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
    payment_method: z.enum(['cash', 'bank_transfer', 'jazzcash', 'easypaisa']).default('cash'),
    received_from: z.string().max(120).optional().default(''),
    notes: z.string().max(300).optional().default(''),
  }).safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid income entry' });
    return;
  }
  const d = parsed.data;
  const pid = req.plantId!;
  const iDate = d.income_date || todayISO();
  const id = newId('inc');
  const now = new Date().toISOString();
  withTransaction(() => {
    db.prepare(`
      INSERT INTO other_income (id, plant_id, title, category, amount, income_date, payment_method, received_from, notes, created_by, created_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `).run(id, pid, d.title, d.category, d.amount, iDate, d.payment_method, d.received_from, d.notes, req.user!.id, now);
    recordLedgerEntry({ plantId: pid, entryDate: iDate, account: d.payment_method === 'cash' ? 'cash' : 'bank', debit: d.amount, credit: 0, description: `Other income: ${d.title}`, refType: 'other_income', refId: id });
    recordLedgerEntry({ plantId: pid, entryDate: iDate, account: 'other_income', debit: 0, credit: d.amount, description: `Other income: ${d.title}`, refType: 'other_income', refId: id });
  });
  res.status(201).json(db.prepare('SELECT * FROM other_income WHERE id = ? AND plant_id = ?').get(id, pid));
});

// ─────────────────────────────────────────────────────────────────────────────
// EMPLOYEES, ATTENDANCE & PAYROLL
// ─────────────────────────────────────────────────────────────────────────────
function mapDesignationToRole(designation: string): 'manager' | 'accountant' | 'rider' | 'staff' {
  if (designation === 'Manager') return 'manager';
  if (designation === 'Accountant') return 'accountant';
  if (RIDER_DESIGNATIONS.has(designation)) return 'rider';
  return 'staff';
}

plantRouter.get('/employees/options', requirePermission('view_dashboard'), (req, res) => {
  const pid = req.plantId!;
  const group = String(req.query.group || '').trim().toLowerCase();
  let sql = `
    SELECT id, name, phone, designation, status, linked_rider_id, area
    FROM employees
    WHERE plant_id = ? AND status = 'active'
  `;
  if (group === 'rider' || group === 'delivery') {
    sql += ` AND designation IN ('Rider', 'Delivery Staff')`;
  } else if (group === 'manager') {
    sql += ` AND designation = 'Manager'`;
  } else if (group === 'accountant') {
    sql += ` AND designation = 'Accountant'`;
  }
  sql += ` ORDER BY name ASC`;
  res.json(db.prepare(sql).all(pid));
});

plantRouter.get('/employees', requirePermission('manage_employees'), (req, res) => {
  const pid = req.plantId!;
  const designation = String(req.query.designation || '').trim();
  const status = String(req.query.status || '').trim();
  const search = String(req.query.search || '').trim();
  let sql = `
    SELECT e.*, u.email as login_email, u.permissions_json, u.is_active as login_active, u.must_change_password
    FROM employees e
    LEFT JOIN users u ON u.id = e.user_id
    WHERE e.plant_id = ?
  `;
  const params: string[] = [pid];
  if (designation) { sql += ` AND e.designation = ?`; params.push(designation); }
  if (status) { sql += ` AND e.status = ?`; params.push(status); }
  if (search) {
    const like = `%${search}%`;
    sql += ` AND (e.name LIKE ? OR e.phone LIKE ? OR e.email LIKE ? OR e.designation LIKE ? OR e.area LIKE ?)`;
    params.push(like, like, like, like, like);
  }
  sql += ` ORDER BY e.status ASC, e.created_at DESC`;
  const employees = db.prepare(sql).all(...params) as Array<Record<string, unknown>>;

  res.json(employees.map((e) => ({
    ...e,
    permissions: (() => { try { return JSON.parse(String(e.permissions_json || '[]')); } catch { return []; } })(),
  })));
});

const employeeSchema = z.object({
  name: z.string().trim().min(2).max(100),
  phone: z.string().trim().min(5).max(30),
  email: z.string().trim().email().optional().or(z.literal('')).default(''),
  address: z.string().max(240).optional().default(''),
  profile_picture: z.string().max(360_000).optional().default(''),
  area: z.string().max(120).optional().default(''),
  cnic: z.string().max(30).optional().default(''),
  designation: z.enum(EMPLOYEE_DESIGNATIONS),
  salary: z.number().min(0).default(0),
  joining_date: z.string().optional(),
  status: z.enum(['active', 'inactive']).optional().default('active'),
  notes: z.string().max(300).optional().default(''),
  create_login: z.boolean().optional().default(false),
  login_email: z.string().trim().email().optional().or(z.literal('')),
  login_password: z.string().min(8).max(128).optional().or(z.literal('')),
  permissions: z.array(z.string()).optional(),
});

plantRouter.post('/employees', requirePermission('manage_employees'), (req, res) => {
  const parsed = employeeSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid employee details' });
    return;
  }
  const d = parsed.data;
  if (d.profile_picture && !isSafeImageInput(d.profile_picture)) {
    res.status(400).json({ error: 'Profile picture must be a valid image or HTTPS URL.' });
    return;
  }
  const pid = req.plantId!;
  const now = new Date().toISOString();
  const mappedRole = mapDesignationToRole(d.designation);

  try {
    const result = withTransaction(() => {
      let userId: string | null = null;
      let tempPassword: string | null = null;
      const loginEmail = normalizeEmail(d.login_email || d.email || '');
      const normPhone = normalizePhone(d.phone);
      if (d.create_login) {
        if (!loginEmail) {
          throw new Error('Provide an email address to enable login access.');
        }
        if (db.prepare('SELECT id FROM users WHERE LOWER(email) = ?').get(loginEmail)) {
          throw new Error('A login account with this email already exists.');
        }
        if (normPhone.length >= 7 && findUserByPhone(normPhone)) {
          throw new Error('A login account with this mobile number already exists.');
        }
        userId = newId('usr');
        const safePerms = (d.permissions && d.permissions.length > 0 ? d.permissions : DEFAULT_ROLE_PERMISSIONS[mappedRole]).filter((p): p is typeof ALL_PERMISSIONS[number] =>
          (ALL_PERMISSIONS as readonly string[]).includes(p)
        );
        if (!d.login_password) {
          tempPassword = generateTempPassword();
        }
        const pwHash = hashPassword(d.login_password || tempPassword!);
        db.prepare(`
          INSERT INTO users (id, plant_id, name, email, phone, password_hash, role, permissions_json, is_active, must_change_password, created_at, updated_at)
          VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
        `).run(userId, pid, d.name, loginEmail, normPhone || d.phone, pwHash, mappedRole, JSON.stringify(safePerms), d.status === 'active' ? 1 : 0, 1, now, now);
      }

      const empId = newId('emp');
      db.prepare(`
        INSERT INTO employees (
          id, plant_id, user_id, name, role, designation, phone, email, address, profile_picture,
          area, cnic, salary, joining_date, status, notes, created_at, updated_at
        )
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      `).run(
        empId, pid, userId, d.name, mappedRole, d.designation, normPhone || d.phone, d.email || loginEmail,
        d.address, d.profile_picture, d.area, d.cnic, d.salary, d.joining_date || todayISO(),
        d.status, d.notes, now, now
      );

      // Automatically link/create a rider record if designation is Rider or Delivery Staff
      const linkedRiderId = ensureLinkedRiderForEmployee({
        plantId: pid,
        employeeId: empId,
        userId,
        name: d.name,
        phone: d.phone,
        address: d.address,
        cnic: d.cnic,
        area: d.area,
        salary: d.salary,
        joiningDate: d.joining_date || todayISO(),
        profilePicture: d.profile_picture,
        designation: d.designation,
        status: d.status,
      });

      return { empId, linkedRiderId, tempPassword, loginEmail: d.create_login ? loginEmail : null };
    });

    logAudit({ plantId: pid, actor: req.user!, action: 'employee.created', entityType: 'employee', entityId: result.empId, details: { name: d.name, designation: d.designation }, ip: req.ip });
    res.status(201).json({
      id: result.empId,
      linked_rider_id: result.linkedRiderId,
      loginEmail: result.loginEmail,
      tempPassword: result.tempPassword,
    });
  } catch (err) {
    res.status(400).json({ error: (err as Error).message });
  }
});

plantRouter.put('/employees/:id', requirePermission('manage_employees'), (req, res) => {
  const parsed = employeeSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid employee details' });
    return;
  }
  const d = parsed.data;
  if (d.profile_picture && !isSafeImageInput(d.profile_picture)) {
    res.status(400).json({ error: 'Profile picture must be a valid image or HTTPS URL.' });
    return;
  }
  const pid = req.plantId!;
  const existing = db.prepare(`SELECT * FROM employees WHERE id = ? AND plant_id = ?`).get(req.params.id, pid) as Record<string, unknown> | undefined;
  if (!existing) {
    res.status(404).json({ error: 'Employee not found' });
    return;
  }
  const now = new Date().toISOString();
  const mappedRole = mapDesignationToRole(d.designation);

  try {
    const out = withTransaction(() => {
      let userId = (existing.user_id as string | null) || null;
      let tempPassword: string | null = null;
      const loginEmail = normalizeEmail(d.login_email || d.email || '');
      const normPhone = normalizePhone(d.phone);

      if (userId) {
        if (normPhone.length >= 7 && findUserByPhone(normPhone, userId)) {
          throw new Error('A login account with this mobile number already exists.');
        }
        const nextEmail = d.login_email ? normalizeEmail(d.login_email) : '';
        if (nextEmail && db.prepare('SELECT id FROM users WHERE LOWER(email) = ? AND id != ?').get(nextEmail, userId)) {
          throw new Error('A login account with this email already exists.');
        }
        const safePerms = (d.permissions && d.permissions.length > 0 ? d.permissions : DEFAULT_ROLE_PERMISSIONS[mappedRole]).filter((p): p is typeof ALL_PERMISSIONS[number] =>
          (ALL_PERMISSIONS as readonly string[]).includes(p)
        );
        if (nextEmail) {
          db.prepare(`
            UPDATE users SET name = ?, email = ?, phone = ?, role = ?, permissions_json = ?, is_active = ?, updated_at = ?
            WHERE id = ? AND plant_id = ?
          `).run(d.name, nextEmail, normPhone || d.phone, mappedRole, JSON.stringify(safePerms), d.status === 'active' ? 1 : 0, now, userId, pid);
        } else {
          db.prepare(`
            UPDATE users SET name = ?, phone = ?, role = ?, permissions_json = ?, is_active = ?, updated_at = ?
            WHERE id = ? AND plant_id = ?
          `).run(d.name, normPhone || d.phone, mappedRole, JSON.stringify(safePerms), d.status === 'active' ? 1 : 0, now, userId, pid);
        }
        if (d.status !== 'active') {
          db.prepare('UPDATE sessions SET revoked_at = ? WHERE user_id = ?').run(now, userId);
        }
      } else if (d.create_login && loginEmail) {
        if (db.prepare('SELECT id FROM users WHERE LOWER(email) = ?').get(loginEmail)) {
          throw new Error('A login account with this email already exists.');
        }
        if (normPhone.length >= 7 && findUserByPhone(normPhone)) {
          throw new Error('A login account with this mobile number already exists.');
        }
        userId = newId('usr');
        tempPassword = d.login_password ? null : generateTempPassword();
        const safePerms = (d.permissions && d.permissions.length > 0 ? d.permissions : DEFAULT_ROLE_PERMISSIONS[mappedRole]).filter((p): p is typeof ALL_PERMISSIONS[number] =>
          (ALL_PERMISSIONS as readonly string[]).includes(p)
        );
        db.prepare(`
          INSERT INTO users (id, plant_id, name, email, phone, password_hash, role, permissions_json, is_active, must_change_password, created_at, updated_at)
          VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
        `).run(userId, pid, d.name, loginEmail, normPhone || d.phone, hashPassword(d.login_password || tempPassword!), mappedRole, JSON.stringify(safePerms), d.status === 'active' ? 1 : 0, 1, now, now);
      }

      db.prepare(`
        UPDATE employees SET
          user_id = ?, name = ?, role = ?, designation = ?, phone = ?, email = ?, address = ?,
          profile_picture = COALESCE(NULLIF(?, ''), profile_picture), area = ?, cnic = ?,
          salary = ?, joining_date = ?, status = ?, notes = ?, updated_at = ?
        WHERE id = ? AND plant_id = ?
      `).run(
        userId, d.name, mappedRole, d.designation, normPhone || d.phone, d.email || loginEmail, d.address,
        d.profile_picture, d.area, d.cnic, d.salary, d.joining_date || String(existing.joining_date || todayISO()),
        d.status, d.notes, now, req.params.id, pid
      );

      // Dynamically sync linked rider record on designation or status change!
      const linkedRiderId = ensureLinkedRiderForEmployee({
        plantId: pid,
        employeeId: req.params.id,
        userId,
        name: d.name,
        phone: d.phone,
        address: d.address,
        cnic: d.cnic,
        area: d.area,
        salary: d.salary,
        joiningDate: d.joining_date || String(existing.joining_date || todayISO()),
        profilePicture: d.profile_picture || String(existing.profile_picture || ''),
        designation: d.designation,
        status: d.status,
        existingLinkedRiderId: (existing.linked_rider_id as string | null) || null,
      });

      return { linkedRiderId, tempPassword };
    });

    logAudit({ plantId: pid, actor: req.user!, action: 'employee.updated', entityType: 'employee', entityId: req.params.id, details: { designation: d.designation, status: d.status }, ip: req.ip });
    res.json({ ok: true, linked_rider_id: out.linkedRiderId, tempPassword: out.tempPassword });
  } catch (err) {
    res.status(400).json({ error: (err as Error).message });
  }
});

plantRouter.post('/employees/:id/reset-password', requirePermission('manage_employees'), (req, res) => {
  const pid = req.plantId!;
  const emp = db.prepare('SELECT user_id, name, email FROM employees WHERE id = ? AND plant_id = ?').get(req.params.id, pid) as { user_id: string | null; name: string; email: string } | undefined;
  if (!emp || !emp.user_id) {
    res.status(404).json({ error: 'This employee does not have a login account.' });
    return;
  }
  const tempPassword = generateTempPassword();
  const now = new Date().toISOString();
  withTransaction(() => {
    db.prepare('UPDATE users SET password_hash = ?, must_change_password = 1, updated_at = ? WHERE id = ? AND plant_id = ?').run(hashPassword(tempPassword), now, emp.user_id, pid);
    db.prepare('UPDATE sessions SET revoked_at = ? WHERE user_id = ?').run(now, emp.user_id);
  });
  logAudit({ plantId: pid, actor: req.user!, action: 'employee.temp_password_issued', entityType: 'employee', entityId: req.params.id, ip: req.ip });
  res.json({ ok: true, name: emp.name, tempPassword, mustChangePassword: true });
});

plantRouter.post('/employees/:id/reset-link', requirePermission('manage_employees'), (req, res) => {
  const pid = req.plantId!;
  const emp = db.prepare('SELECT user_id, name FROM employees WHERE id = ? AND plant_id = ?').get(req.params.id, pid) as { user_id: string | null; name: string } | undefined;
  if (!emp || !emp.user_id) {
    res.status(404).json({ error: 'Employee login not found' });
    return;
  }
  const token = createPasswordResetToken(emp.user_id, req.user!.id);
  res.json(token);
});

plantRouter.get('/attendance', requirePermission('manage_employees'), (req, res) => {
  const pid = req.plantId!;
  const date = String(req.query.date || todayISO());
  res.json(db.prepare(`
    SELECT a.*, e.name as employee_name, e.role
    FROM attendance a JOIN employees e ON e.id = a.employee_id
    WHERE a.plant_id = ? AND a.attendance_date = ?
  `).all(pid, date));
});

plantRouter.post('/attendance', requirePermission('manage_employees'), (req, res) => {
  const parsed = z.object({
    employee_id: z.string().min(1),
    attendance_date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
    status: z.enum(['present', 'absent', 'leave', 'half_day']),
    notes: z.string().max(200).optional().default(''),
  }).safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid attendance record' });
    return;
  }
  const d = parsed.data;
  const pid = req.plantId!;
  if (!db.prepare('SELECT id FROM employees WHERE id = ? AND plant_id = ?').get(d.employee_id, pid)) {
    res.status(404).json({ error: 'Employee not found' });
    return;
  }
  db.prepare(`
    INSERT INTO attendance (id, plant_id, employee_id, attendance_date, status, notes, created_at)
    VALUES (?, ?, ?, ?, ?, ?, ?)
    ON CONFLICT(plant_id, employee_id, attendance_date) DO UPDATE SET status = excluded.status, notes = excluded.notes
  `).run(newId('att'), pid, d.employee_id, d.attendance_date, d.status, d.notes, new Date().toISOString());
  res.json({ ok: true });
});

plantRouter.get('/salaries', requirePermission('manage_employees'), (req, res) => {
  const pid = req.plantId!;
  res.json(db.prepare(`SELECT * FROM salary_payments WHERE plant_id = ? ORDER BY payment_date DESC, created_at DESC LIMIT 120`).all(pid));
});

plantRouter.post('/salaries', requirePermission('manage_employees'), (req, res) => {
  const parsed = z.object({
    employee_id: z.string().nullable().optional(),
    rider_id: z.string().nullable().optional(),
    recipient_name: z.string().trim().min(2).max(100),
    payment_type: z.enum(['salary', 'advance']),
    amount: z.number().positive(),
    month_key: z.string().regex(/^\d{4}-\d{2}$/),
    payment_method: z.enum(['cash', 'bank_transfer', 'jazzcash', 'easypaisa']),
    notes: z.string().max(300).optional().default(''),
  }).safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid salary payment' });
    return;
  }
  const d = parsed.data;
  const pid = req.plantId!;
  const id = newId('slp');
  const expenseId = newId('exp');
  const today = todayISO();
  const now = new Date().toISOString();

  withTransaction(() => {
    let designationSnap = '';
    let resolvedRiderId = d.rider_id || null;
    if (d.employee_id) {
      const emp = db.prepare('SELECT designation, linked_rider_id FROM employees WHERE id = ? AND plant_id = ?').get(d.employee_id, pid) as { designation: string; linked_rider_id: string | null } | undefined;
      if (emp) {
        designationSnap = emp.designation || '';
        if (!resolvedRiderId && emp.linked_rider_id) resolvedRiderId = emp.linked_rider_id;
      }
    }
    const isRider = Boolean(resolvedRiderId) || RIDER_DESIGNATIONS.has(designationSnap);
    const expCategory = isRider ? 'Rider Salaries' : 'Employee Salaries';
    const expTitle = `${d.payment_type === 'advance' ? 'Salary Advance' : 'Salary'} — ${d.recipient_name} (${d.month_key})`;

    // Create ONE linked expense row (source='salary') so Expenses & P&L NEVER double-count salaries!
    db.prepare(`
      INSERT INTO expenses (
        id, plant_id, title, category, amount, expense_date, payment_method, paid_to,
        status, reference_no, notes, created_by, approved_by, source, is_deleted, created_at, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'paid', ?, ?, ?, ?, 'salary', 0, ?, ?)
    `).run(expenseId, pid, expTitle, expCategory, d.amount, today, d.payment_method, d.recipient_name, id, d.notes, req.user!.id, req.user!.id, now, now);

    db.prepare(`
      INSERT INTO salary_payments (
        id, plant_id, employee_id, rider_id, recipient_name, payment_type, amount, month_key,
        payment_method, payment_date, notes, created_by, expense_id, designation_snapshot, created_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `).run(id, pid, d.employee_id || null, resolvedRiderId, d.recipient_name, d.payment_type, d.amount, d.month_key, d.payment_method, today, d.notes, req.user!.id, expenseId, designationSnap, now);

    if (d.employee_id && d.payment_type === 'advance') {
      db.prepare('UPDATE employees SET advance_balance = advance_balance + ?, updated_at = ? WHERE id = ? AND plant_id = ?').run(d.amount, now, d.employee_id, pid);
    }

    recordLedgerEntry({ plantId: pid, entryDate: today, account: 'salary', debit: d.amount, credit: 0, description: expTitle, refType: 'salary', refId: id });
    recordLedgerEntry({ plantId: pid, entryDate: today, account: d.payment_method === 'cash' ? 'cash' : 'bank', debit: 0, credit: d.amount, description: `Paid ${d.recipient_name}`, refType: 'salary', refId: id });
  });

  logAudit({ plantId: pid, actor: req.user!, action: 'salary.paid', entityType: 'salary', entityId: id, details: { recipient: d.recipient_name, amount: d.amount }, ip: req.ip });
  res.status(201).json({ id, expense_id: expenseId });
});

// ─────────────────────────────────────────────────────────────────────────────
// SUPPLIERS & PURCHASES
// ─────────────────────────────────────────────────────────────────────────────
plantRouter.get('/suppliers', requirePermission('manage_suppliers'), (req, res) => {
  const pid = req.plantId!;
  const suppliers = db.prepare(`SELECT * FROM suppliers WHERE plant_id = ? ORDER BY created_at DESC`).all(pid);
  const purchases = db.prepare(`
    SELECT pu.*, s.name as supplier_name FROM purchases pu JOIN suppliers s ON s.id = pu.supplier_id
    WHERE pu.plant_id = ? ORDER BY pu.purchase_date DESC, pu.created_at DESC LIMIT 100
  `).all(pid);
  res.json({ suppliers, purchases });
});

plantRouter.post('/suppliers', requirePermission('manage_suppliers'), (req, res) => {
  const parsed = z.object({
    name: z.string().trim().min(2).max(120),
    phone: z.string().max(30).optional().default(''),
    email: z.string().max(120).optional().default(''),
    address: z.string().max(240).optional().default(''),
    notes: z.string().max(300).optional().default(''),
  }).safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid supplier details' });
    return;
  }
  const d = parsed.data;
  const pid = req.plantId!;
  const id = newId('sup');
  const now = new Date().toISOString();
  db.prepare(`
    INSERT INTO suppliers (id, plant_id, name, phone, email, address, notes, status, created_at, updated_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, 'active', ?, ?)
  `).run(id, pid, d.name, d.phone, d.email, d.address, d.notes, now, now);
  res.status(201).json(db.prepare('SELECT * FROM suppliers WHERE id = ? AND plant_id = ?').get(id, pid));
});

plantRouter.post('/purchases', requirePermission('manage_suppliers'), (req, res) => {
  const parsed = z.object({
    supplier_id: z.string().min(1),
    invoice_no: z.string().trim().min(1).max(60),
    category: z.string().trim().min(2).max(80),
    quantity: z.number().int().min(1),
    unit_cost: z.number().min(0),
    paid_amount: z.number().min(0),
    payment_method: z.enum(['cash', 'bank_transfer', 'jazzcash', 'easypaisa']).default('cash'),
    purchase_date: z.string().optional(),
    add_to_new_bottles: z.boolean().optional().default(false),
    notes: z.string().max(300).optional().default(''),
  }).safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid purchase' });
    return;
  }
  const d = parsed.data;
  const pid = req.plantId!;
  const supplier = db.prepare('SELECT id, name FROM suppliers WHERE id = ? AND plant_id = ?').get(d.supplier_id, pid) as { id: string; name: string } | undefined;
  if (!supplier) {
    res.status(404).json({ error: 'Supplier not found' });
    return;
  }
  const totalAmount = d.quantity * d.unit_cost;
  const paid = Math.min(totalAmount, d.paid_amount);
  const due = Math.max(0, totalAmount - paid);
  const pDate = d.purchase_date && /^\d{4}-\d{2}-\d{2}$/.test(d.purchase_date) ? d.purchase_date : todayISO();
  const id = newId('pur');
  const now = new Date().toISOString();

  withTransaction(() => {
    db.prepare(`
      INSERT INTO purchases (id, plant_id, supplier_id, invoice_no, category, quantity, unit_cost, total_amount, paid_amount, due_amount, purchase_date, notes, created_by, created_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `).run(id, pid, supplier.id, d.invoice_no, d.category, d.quantity, d.unit_cost, totalAmount, paid, due, pDate, d.notes, req.user!.id, now);

    if (due > 0) {
      db.prepare('UPDATE suppliers SET balance = balance + ?, updated_at = ? WHERE id = ? AND plant_id = ?').run(due, now, supplier.id, pid);
      recordLedgerEntry({ plantId: pid, entryDate: pDate, account: 'payable', debit: 0, credit: due, description: `Payable to ${supplier.name} (${d.invoice_no})`, refType: 'purchase', refId: id });
    }
    if (paid > 0) {
      db.prepare(`INSERT INTO payments (id, plant_id, party_type, party_id, party_name, purchase_id, amount, direction, method, payment_date, notes, created_by, created_at) VALUES (?, ?, 'supplier', ?, ?, ?, ?, 'out', ?, ?, ?, ?, ?)`)
        .run(newId('pay'), pid, supplier.id, supplier.name, id, paid, d.payment_method, pDate, `Purchase ${d.invoice_no}`, req.user!.id, now);
      recordLedgerEntry({ plantId: pid, entryDate: pDate, account: d.payment_method === 'cash' ? 'cash' : 'bank', debit: 0, credit: paid, description: `Purchase paid ${supplier.name}`, refType: 'purchase', refId: id });
    }
    recordLedgerEntry({ plantId: pid, entryDate: pDate, account: 'expense', debit: totalAmount, credit: 0, description: `Purchase: ${d.category} (${d.quantity})`, refType: 'purchase', refId: id });

    if (d.add_to_new_bottles) {
      db.prepare('UPDATE inventory SET new_bottle_stock = new_bottle_stock + ?, updated_at = ? WHERE plant_id = ?').run(d.quantity, now, pid);
      db.prepare(`INSERT INTO bottle_transactions (id, plant_id, tx_type, quantity, direction, notes, created_by, tx_date, created_at) VALUES (?, ?, 'purchase_new', ?, 'in', ?, ?, ?, ?)`)
        .run(newId('btx'), pid, d.quantity, `Supplier purchase ${d.invoice_no}`, req.user!.id, pDate, now);
    }
  });
  res.status(201).json({ id });
});

plantRouter.post('/suppliers/:id/pay', requirePermission('manage_suppliers'), (req, res) => {
  const parsed = z.object({
    amount: z.number().positive(),
    method: z.enum(['cash', 'bank_transfer', 'jazzcash', 'easypaisa']),
    notes: z.string().max(200).optional().default(''),
  }).safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid payment' });
    return;
  }
  const pid = req.plantId!;
  const d = parsed.data;
  const sup = db.prepare('SELECT id, name FROM suppliers WHERE id = ? AND plant_id = ?').get(req.params.id, pid) as { id: string; name: string } | undefined;
  if (!sup) {
    res.status(404).json({ error: 'Supplier not found' });
    return;
  }
  const today = todayISO();
  const now = new Date().toISOString();
  const payId = newId('pay');
  withTransaction(() => {
    db.prepare('UPDATE suppliers SET balance = MAX(0, balance - ?), updated_at = ? WHERE id = ? AND plant_id = ?').run(d.amount, now, sup.id, pid);
    db.prepare(`INSERT INTO payments (id, plant_id, party_type, party_id, party_name, amount, direction, method, payment_date, notes, created_by, created_at) VALUES (?, ?, 'supplier', ?, ?, ?, 'out', ?, ?, ?, ?, ?)`)
      .run(payId, pid, sup.id, sup.name, d.amount, d.method, today, d.notes || 'Supplier settlement', req.user!.id, now);
    recordLedgerEntry({ plantId: pid, entryDate: today, account: 'payable', debit: d.amount, credit: 0, description: `Paid supplier ${sup.name}`, refType: 'payment', refId: payId });
    recordLedgerEntry({ plantId: pid, entryDate: today, account: d.method === 'cash' ? 'cash' : 'bank', debit: 0, credit: d.amount, description: `Supplier payment ${sup.name}`, refType: 'payment', refId: payId });
  });
  res.json({ ok: true });
});

// ─────────────────────────────────────────────────────────────────────────────
// ACCOUNTING & FINANCIALS
// ─────────────────────────────────────────────────────────────────────────────
plantRouter.get('/accounting', requirePermission('manage_accounting'), (req, res) => {
  const pid = req.plantId!;
  const { start, end } = resolveDateRange(String(req.query.range || 'this_month'), String(req.query.from || ''), String(req.query.to || ''));
  const fin = computePlantFinancials(pid, start, end);

  const ledger = db.prepare(`
    SELECT * FROM ledger_entries WHERE plant_id = ? AND entry_date BETWEEN ? AND ? ORDER BY entry_date DESC, created_at DESC LIMIT 200
  `).all(pid, start, end);
  const closings = db.prepare(`SELECT * FROM daily_closings WHERE plant_id = ? ORDER BY closing_date DESC LIMIT 30`).all(pid);
  const otherIncomeRows = db.prepare(`SELECT * FROM other_income WHERE plant_id = ? AND income_date BETWEEN ? AND ? ORDER BY income_date DESC`).all(pid, start, end);

  res.json({
    range: { start, end },
    finance: fin,
    balances: {
      cashInHand: fin.cashInHand,
      bankBalance: fin.bankBalance,
      customerReceivables: fin.outstandingReceivables,
      supplierPayables: fin.outstandingPayables,
    },
    pnl: {
      waterRevenue: fin.waterSales,
      bottleRevenue: fin.bottleSales,
      deliveryRevenue: fin.deliveryRevenue,
      otherIncome: fin.otherIncome,
      totalDiscounts: fin.totalDiscounts,
      refundsTotal: fin.refundsTotal,
      totalIncome: fin.totalRevenue,
      cogs: fin.cogs,
      grossProfit: fin.grossProfit,
      operatingExpenses: fin.manualExpenses,
      salaries: fin.salariesPaid,
      totalCosts: fin.totalExpenses,
      netProfit: fin.netProfit,
      isLoss: fin.isLoss,
    },
    otherIncomeRows,
    ledger,
    closings,
  });
});

plantRouter.post('/accounting/daily-closing', requirePermission('manage_accounting'), (req, res) => {
  const parsed = z.object({
    closing_date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
    opening_cash: z.number().min(0),
    actual_cash: z.number().min(0),
    notes: z.string().max(400).optional().default(''),
  }).safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid daily closing input' });
    return;
  }
  const d = parsed.data;
  const pid = req.plantId!;
  const cashSales = db.prepare(`SELECT COALESCE(SUM(paid_amount), 0) as t FROM sales WHERE plant_id = ? AND sale_date = ? AND payment_method = 'cash'`).get(pid, d.closing_date) as { t: number };
  const cashColl = db.prepare(`SELECT COALESCE(SUM(amount), 0) as t FROM payments WHERE plant_id = ? AND payment_date = ? AND direction = 'in' AND method = 'cash' AND sale_id IS NULL`).get(pid, d.closing_date) as { t: number };
  const cashExp = db.prepare(`SELECT COALESCE(SUM(amount), 0) as t FROM expenses WHERE plant_id = ? AND expense_date = ? AND payment_method = 'cash' AND is_deleted = 0`).get(pid, d.closing_date) as { t: number };
  const cashSal = db.prepare(`SELECT COALESCE(SUM(amount), 0) as t FROM salary_payments WHERE plant_id = ? AND payment_date = ? AND payment_method = 'cash'`).get(pid, d.closing_date) as { t: number };

  const expected = d.opening_cash + Number(cashSales.t) + Number(cashColl.t) - Number(cashExp.t) - Number(cashSal.t);
  const variance = d.actual_cash - expected;

  db.prepare(`
    INSERT INTO daily_closings (id, plant_id, closing_date, opening_cash, cash_sales, cash_collections, cash_expenses, cash_salaries, expected_cash, actual_cash, variance, notes, closed_by, created_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    ON CONFLICT(plant_id, closing_date) DO UPDATE SET
      opening_cash = excluded.opening_cash, expected_cash = excluded.expected_cash,
      actual_cash = excluded.actual_cash, variance = excluded.variance, notes = excluded.notes
  `).run(newId('dcl'), pid, d.closing_date, d.opening_cash, cashSales.t, cashColl.t, cashExp.t, cashSal.t, expected, d.actual_cash, variance, d.notes, req.user!.id, new Date().toISOString());

  logAudit({ plantId: pid, actor: req.user!, action: 'accounting.daily_closing', entityType: 'daily_closing', entityId: d.closing_date, details: { expected, actual: d.actual_cash, variance }, ip: req.ip });
  res.json({ expected, actual: d.actual_cash, variance });
});

// ─────────────────────────────────────────────────────────────────────────────
// REPORTS (ALL 12 TYPES)
// ─────────────────────────────────────────────────────────────────────────────
plantRouter.get('/reports/:type', requirePermission('view_reports'), (req, res) => {
  const pid = req.plantId!;
  const { start, end } = resolveDateRange(String(req.query.range || 'this_month'), String(req.query.from || ''), String(req.query.to || ''));
  const type = req.params.type;

  let rows: unknown[] = [];
  let title = 'Report';

  switch (type) {
    case 'daily_sales':
      title = 'Daily Sales Report';
      rows = db.prepare(`SELECT sale_date, COUNT(*) as invoices, SUM(water_qty) as water_qty, SUM(bottle_qty) as bottle_qty, SUM(total_amount) as total, SUM(paid_amount) as paid, SUM(due_amount) as due FROM sales WHERE plant_id = ? AND sale_date BETWEEN ? AND ? GROUP BY sale_date ORDER BY sale_date DESC`).all(pid, start, end);
      break;
    case 'monthly_sales':
      title = 'Monthly Sales Report';
      rows = db.prepare(`SELECT substr(sale_date,1,7) as month, COUNT(*) as invoices, SUM(water_amount) as water_sales, SUM(bottle_amount) as bottle_sales, SUM(total_amount) as total FROM sales WHERE plant_id = ? AND sale_date BETWEEN ? AND ? GROUP BY substr(sale_date,1,7) ORDER BY month DESC`).all(pid, start, end);
      break;
    case 'water_sales':
      title = 'Water Refill Sales Report';
      rows = db.prepare(`SELECT invoice_no, sale_date, customer_name, water_qty, water_unit_price, water_amount, payment_method FROM sales WHERE plant_id = ? AND water_qty > 0 AND sale_date BETWEEN ? AND ? ORDER BY sale_date DESC`).all(pid, start, end);
      break;
    case 'bottle_sales':
      title = 'New Bottle Sales Report';
      rows = db.prepare(`SELECT invoice_no, sale_date, customer_name, bottle_qty, bottle_unit_price, bottle_amount, payment_method FROM sales WHERE plant_id = ? AND bottle_qty > 0 AND sale_date BETWEEN ? AND ? ORDER BY sale_date DESC`).all(pid, start, end);
      break;
    case 'expenses':
      title = 'Expense Report';
      rows = db.prepare(`SELECT expense_date, category, amount, payment_method, reference_no, notes FROM expenses WHERE plant_id = ? AND is_deleted = 0 AND expense_date BETWEEN ? AND ? ORDER BY expense_date DESC`).all(pid, start, end);
      break;
    case 'pnl': {
      title = 'Profit & Loss Report (Centralized)';
      const fin = computePlantFinancials(pid, start, end);
      rows = [
        { line_item: 'Water Refill Sales', amount: fin.waterSales },
        { line_item: 'New Bottle Sales', amount: fin.bottleSales },
        { line_item: 'Delivery Revenue', amount: fin.deliveryRevenue },
        { line_item: 'Other Income', amount: fin.otherIncome },
        { line_item: 'Discounts Granted', amount: -fin.totalDiscounts },
        { line_item: 'Refunds Issued', amount: -fin.refundsTotal },
        { line_item: 'Total Net Revenue', amount: fin.totalRevenue },
        { line_item: 'Cost of Goods Sold (Purchases)', amount: -fin.cogs },
        { line_item: 'Gross Profit', amount: fin.grossProfit },
        { line_item: 'Operating Expenses (excl. Salaries)', amount: -fin.manualExpenses },
        { line_item: 'Employee & Rider Salaries (once)', amount: -fin.salariesPaid },
        { line_item: fin.isLoss ? 'NET LOSS' : 'NET PROFIT', amount: fin.netProfit },
        { line_item: 'Actual Cash Inflow (Period)', amount: fin.actualCashInflow },
        { line_item: 'Outstanding Receivables (Unpaid)', amount: fin.outstandingReceivables },
        { line_item: 'Outstanding Payables & Pending Exp.', amount: fin.outstandingPayables },
      ];
      break;
    }
    case 'customers':
      title = 'Customer Report';
      rows = db.prepare(`SELECT customer_code, name, short_name, phone, area, customer_type, bottle_ownership_type, owned_bottles, plant_bottles_held, total_water_purchased, total_bottles_purchased, total_payments, outstanding_balance, status FROM customers WHERE plant_id = ? ORDER BY name ASC`).all(pid);
      break;
    case 'rider_performance':
      title = 'Rider Performance Report';
      rows = db.prepare(`
        SELECT r.name, COALESCE(e.designation, 'Rider') as designation, r.area, r.status,
          COUNT(d.id) as total_orders,
          SUM(CASE WHEN d.status = 'delivered' THEN 1 ELSE 0 END) as completed,
          SUM(CASE WHEN d.status = 'partially_delivered' THEN 1 ELSE 0 END) as partial,
          SUM(CASE WHEN d.status = 'failed' THEN 1 ELSE 0 END) as failed,
          COALESCE(SUM(d.delivered_water_qty + d.delivered_bottle_qty), 0) as bottles_delivered,
          COALESCE(SUM(d.returned_empty_qty), 0) as empties_collected,
          COALESCE(SUM(d.collected_amount), 0) as cash_collected
        FROM riders r
        LEFT JOIN employees e ON e.linked_rider_id = r.id
        LEFT JOIN deliveries d ON d.rider_id = r.id AND d.scheduled_date BETWEEN ? AND ?
        WHERE r.plant_id = ?
        GROUP BY r.id
      `).all(start, end, pid);
      break;
    case 'deliveries':
      title = 'Delivery Report';
      rows = db.prepare(`SELECT d.order_no, d.scheduled_date, c.name as customer, COALESCE(r.name, 'Unassigned') as rider, d.requested_water_qty, d.delivered_water_qty, d.returned_empty_qty, d.collected_amount, d.status FROM deliveries d JOIN customers c ON c.id = d.customer_id LEFT JOIN riders r ON r.id = d.rider_id WHERE d.plant_id = ? AND d.scheduled_date BETWEEN ? AND ? ORDER BY d.scheduled_date DESC`).all(pid, start, end);
      break;
    case 'inventory':
      title = 'Bottle Inventory Report';
      rows = db.prepare(`SELECT tx_date, tx_type, direction, quantity, notes FROM bottle_transactions WHERE plant_id = ? AND tx_date BETWEEN ? AND ? ORDER BY created_at DESC`).all(pid, start, end);
      break;
    case 'payments':
      title = 'Payments Report';
      rows = db.prepare(`SELECT payment_date, party_type, party_name, direction, method, amount, reference_no, notes FROM payments WHERE plant_id = ? AND payment_date BETWEEN ? AND ? ORDER BY payment_date DESC`).all(pid, start, end);
      break;
    case 'outstanding':
      title = 'Outstanding Balances Report';
      rows = db.prepare(`SELECT name, phone, customer_type, address, outstanding_balance, total_payments FROM customers WHERE plant_id = ? AND outstanding_balance > 0 ORDER BY outstanding_balance DESC`).all(pid);
      break;
    default:
      res.status(400).json({ error: 'Unknown report type' });
      return;
  }

  res.json({ title, type, range: { start, end }, rows });
});

// ─────────────────────────────────────────────────────────────────────────────
// NOTIFICATIONS, AUDIT LOGS & SETTINGS
// ─────────────────────────────────────────────────────────────────────────────
plantRouter.get('/notifications', (req, res) => {
  const pid = req.plantId!;
  res.json(db.prepare(`SELECT * FROM notifications WHERE plant_id = ? ORDER BY created_at DESC LIMIT 80`).all(pid));
});

plantRouter.post('/notifications/:id/read', (req, res) => {
  db.prepare(`UPDATE notifications SET is_read = 1 WHERE id = ? AND plant_id = ?`).run(req.params.id, req.plantId!);
  res.json({ ok: true });
});

plantRouter.post('/notifications/read-all', (req, res) => {
  db.prepare(`UPDATE notifications SET is_read = 1 WHERE plant_id = ?`).run(req.plantId!);
  res.json({ ok: true });
});

plantRouter.post('/notifications/whatsapp', requirePermission('manage_customers'), (req, res) => {
  const parsed = z.object({
    phone: z.string().min(6).max(30),
    message: z.string().min(3).max(500),
  }).safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Provide recipient phone and message.' });
    return;
  }
  const configured = Boolean(process.env.WHATSAPP_API_URL && process.env.WHATSAPP_API_TOKEN);
  createNotification({
    plantId: req.plantId!,
    title: `WhatsApp to ${parsed.data.phone}`,
    message: parsed.data.message,
    type: configured ? 'info' : 'warning',
    channel: 'whatsapp',
  });
  res.status(configured ? 202 : 200).json({
    sent: false,
    configured,
    status: configured ? 'queued_for_provider' : 'not_configured',
    message: configured
      ? 'Notification queued for WhatsApp provider delivery.'
      : 'WhatsApp API credentials are not configured on the server. The message was logged locally and NOT sent.',
  });
});

plantRouter.get('/audit-logs', requirePermission('manage_settings'), (req, res) => {
  res.json(db.prepare(`SELECT * FROM audit_logs WHERE plant_id = ? ORDER BY created_at DESC LIMIT 120`).all(req.plantId!));
});

plantRouter.get('/settings', requirePermission('manage_settings'), (req, res) => {
  const pid = req.plantId!;
  const plant = db.prepare(`SELECT * FROM plants WHERE id = ?`).get(pid);
  const subscription = db.prepare(`
    SELECT s.*, pl.name as plan_name, pl.code as plan_code, pl.max_customers, pl.max_riders, pl.max_staff
    FROM subscriptions s JOIN plans pl ON pl.id = s.plan_id WHERE s.plant_id = ?
  `).get(pid);
  res.json({ plant, subscription, integrations: getIntegrationStatus() });
});

plantRouter.put('/settings', requirePermission('manage_settings'), (req, res) => {
  const parsed = z.object({
    name: z.string().trim().min(2).max(120),
    phone: z.string().trim().min(5).max(30),
    address: z.string().max(240).optional().default(''),
    city: z.string().max(80).optional().default(''),
    logo_url: z.string().max(300).optional().default(''),
    water_price: z.number().min(0),
    bottle_price: z.number().min(0),
    delivery_charge: z.number().min(0),
    invoice_prefix: z.string().trim().min(1).max(8),
    invoice_footer: z.string().max(240).optional().default(''),
    low_stock_threshold: z.number().int().min(1),
    filter_reminder_days: z.number().int().min(1).max(365),
    last_filter_replaced_at: z.string().nullable().optional(),
    whatsapp_enabled: z.boolean().optional().default(false),
  }).safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid settings' });
    return;
  }
  const d = parsed.data;
  const pid = req.plantId!;
  // Validate logo URL scheme if provided
  if (d.logo_url && !/^https?:\/\//i.test(d.logo_url)) {
    res.status(400).json({ error: 'Logo URL must start with http:// or https://' });
    return;
  }
  db.prepare(`
    UPDATE plants SET
      name = ?, phone = ?, address = ?, city = ?, logo_url = ?, water_price = ?, bottle_price = ?,
      delivery_charge = ?, invoice_prefix = ?, invoice_footer = ?, low_stock_threshold = ?,
      filter_reminder_days = ?, last_filter_replaced_at = ?, whatsapp_enabled = ?, updated_at = ?
    WHERE id = ?
  `).run(
    d.name, d.phone, d.address, d.city, d.logo_url, d.water_price, d.bottle_price,
    d.delivery_charge, d.invoice_prefix.toUpperCase(), d.invoice_footer, d.low_stock_threshold,
    d.filter_reminder_days, d.last_filter_replaced_at || null, d.whatsapp_enabled ? 1 : 0, new Date().toISOString(), pid
  );
  logAudit({ plantId: pid, actor: req.user!, action: 'plant.settings_updated', entityType: 'plant', entityId: pid, details: d, ip: req.ip });
  res.json({ ok: true, plant: db.prepare('SELECT * FROM plants WHERE id = ?').get(pid) });
});

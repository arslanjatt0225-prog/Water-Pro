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
  getIntegrationStatus,
  logAudit,
  nextInvoiceNo,
  nextOrderNo,
  recordLedgerEntry,
  resolveDateRange,
  todayISO,
} from '../utils.ts';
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

  const todaySales = db.prepare(`
    SELECT COALESCE(SUM(total_amount), 0) as total, COALESCE(SUM(water_amount), 0) as water, COALESCE(SUM(bottle_amount), 0) as bottles, COUNT(*) as orders
    FROM sales WHERE plant_id = ? AND sale_date = ?
  `).get(pid, today) as { total: number; water: number; bottles: number; orders: number };

  const todayExpenses = db.prepare(`
    SELECT COALESCE(SUM(amount), 0) as total FROM expenses WHERE plant_id = ? AND expense_date = ? AND is_deleted = 0
  `).get(pid, today) as { total: number };

  const todaySalaries = db.prepare(`
    SELECT COALESCE(SUM(amount), 0) as total FROM salary_payments WHERE plant_id = ? AND payment_date = ?
  `).get(pid, today) as { total: number };

  const monthRev = db.prepare(`
    SELECT COALESCE(SUM(total_amount), 0) as sales, COALESCE(SUM(paid_amount), 0) as collected
    FROM sales WHERE plant_id = ? AND sale_date >= ?
  `).get(pid, monthStart) as { sales: number; collected: number };

  const monthExp = db.prepare(`
    SELECT COALESCE(SUM(amount), 0) as total FROM expenses WHERE plant_id = ? AND expense_date >= ? AND is_deleted = 0
  `).get(pid, monthStart) as { total: number };

  // Range-filtered order & water production KPIs matching Plant Dashboard reference
  const rangeSales = db.prepare(`
    SELECT COUNT(*) as orders, COALESCE(SUM(water_qty), 0) as water_qty, COALESCE(SUM(total_amount), 0) as total
    FROM sales WHERE plant_id = ? AND sale_date BETWEEN ? AND ?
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
      SUM(CASE WHEN customer_type IN ('home', 'office') AND status = 'active' THEN 1 ELSE 0 END) as active_delivery,
      COALESCE(SUM(outstanding_balance), 0) as receivables
    FROM customers WHERE plant_id = ?
  `).get(pid) as { total: number; active_delivery: number; receivables: number };

  const riderCount = db.prepare(`SELECT COUNT(*) as c FROM riders WHERE plant_id = ? AND status = 'active'`).get(pid) as { c: number };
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
    const s = db.prepare(`SELECT COALESCE(SUM(water_qty), 0) as w, COALESCE(SUM(total_amount), 0) as t, COUNT(*) as c FROM sales WHERE plant_id = ? AND sale_date = ?`).get(pid, d) as { w: number; t: number; c: number };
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

  // Last 14 days daily sales vs expenses
  const dailySeries: Array<{ date: string; label: string; sales: number; expenses: number; profit: number }> = [];
  for (let i = 13; i >= 0; i--) {
    const d = addDaysISO(today, -i);
    const s = db.prepare(`SELECT COALESCE(SUM(total_amount), 0) as t FROM sales WHERE plant_id = ? AND sale_date = ?`).get(pid, d) as { t: number };
    const e = db.prepare(`SELECT COALESCE(SUM(amount), 0) as t FROM expenses WHERE plant_id = ? AND expense_date = ? AND is_deleted = 0`).get(pid, d) as { t: number };
    const label = d.slice(5);
    dailySeries.push({ date: d, label, sales: Number(s.t), expenses: Number(e.t), profit: Number(s.t) - Number(e.t) });
  }

  // Last 6 months series
  const monthlySeries: Array<{ month: string; sales: number; expenses: number; customers: number }> = [];
  const now = new Date();
  for (let i = 5; i >= 0; i--) {
    const dt = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - i, 1));
    const key = dt.toISOString().slice(0, 7);
    const label = dt.toLocaleString('en-US', { month: 'short', timeZone: 'UTC' });
    const s = db.prepare(`SELECT COALESCE(SUM(total_amount), 0) as t FROM sales WHERE plant_id = ? AND substr(sale_date, 1, 7) = ?`).get(pid, key) as { t: number };
    const e = db.prepare(`SELECT COALESCE(SUM(amount), 0) as t FROM expenses WHERE plant_id = ? AND substr(expense_date, 1, 7) = ? AND is_deleted = 0`).get(pid, key) as { t: number };
    const c = db.prepare(`SELECT COUNT(*) as t FROM customers WHERE plant_id = ? AND substr(registration_date, 1, 7) <= ?`).get(pid, key) as { t: number };
    monthlySeries.push({ month: label, sales: Number(s.t), expenses: Number(e.t), customers: Number(c.t) });
  }

  const expenseBreakdown = db.prepare(`
    SELECT category, SUM(amount) as total FROM expenses
    WHERE plant_id = ? AND expense_date >= ? AND is_deleted = 0
    GROUP BY category ORDER BY total DESC LIMIT 6
  `).all(pid, monthStart);

  const deliveryPerf = db.prepare(`
    SELECT status, COUNT(*) as count FROM deliveries
    WHERE plant_id = ? AND scheduled_date BETWEEN ? AND ?
    GROUP BY status
  `).all(pid, rangeStart, rangeEnd);

  const recentSales = db.prepare(`
    SELECT id, invoice_no, customer_name, channel, water_qty, bottle_qty, total_amount, paid_amount, due_amount, payment_method, payment_status, sale_date
    FROM sales WHERE plant_id = ? ORDER BY created_at DESC LIMIT 6
  `).all(pid);

  const recentOrders = db.prepare(`
    SELECT d.id, d.order_no, c.name as customer_name, d.requested_water_qty, d.requested_bottle_qty,
           d.total_amount, d.status, d.scheduled_date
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
    stats: {
      todaySales: Number(todaySales.total),
      todayOrders: Number(todaySales.orders),
      todayWaterSales: Number(todaySales.water),
      todayBottleSales: Number(todaySales.bottles),
      todayExpenses: Number(todayExpenses.total) + Number(todaySalaries.total),
      todayNet: Number(todaySales.total) - (Number(todayExpenses.total) + Number(todaySalaries.total)),
      monthlyRevenue: Number(monthRev.sales),
      monthlyCollected: Number(monthRev.collected),
      monthlyExpenses: Number(monthExp.total),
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
      outstandingBalances: Number(customerStats.receivables),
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
  let sql = `
    SELECT c.*, r.name as rider_name
    FROM customers c
    LEFT JOIN riders r ON r.id = c.assigned_rider_id AND r.plant_id = c.plant_id
    WHERE c.plant_id = ?
  `;
  const params: string[] = [pid];
  if (search) {
    sql += ` AND (c.name LIKE ? OR c.phone LIKE ? OR c.address LIKE ?)`;
    const like = `%${search}%`;
    params.push(like, like, like);
  }
  if (type) {
    sql += ` AND c.customer_type = ?`;
    params.push(type);
  }
  sql += ` ORDER BY c.created_at DESC`;
  res.json(db.prepare(sql).all(...params));
});

const customerSchema = z.object({
  name: z.string().trim().min(2).max(120),
  phone: z.string().trim().min(5).max(30),
  secondary_phone: z.string().trim().max(30).optional().default(''),
  address: z.string().trim().max(260).optional().default(''),
  lat: z.number().nullable().optional(),
  lng: z.number().nullable().optional(),
  customer_type: z.enum(['home', 'office', 'walk_in', 'refill']).default('home'),
  delivery_preference: z.string().max(60).optional().default('on_demand'),
  assigned_rider_id: z.string().nullable().optional(),
  owned_bottles: z.number().int().min(0).optional().default(0),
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
  const pid = req.plantId!;
  if (d.assigned_rider_id) {
    const validRider = db.prepare('SELECT id FROM riders WHERE id = ? AND plant_id = ?').get(d.assigned_rider_id, pid);
    if (!validRider) {
      res.status(400).json({ error: 'Selected rider does not belong to this plant.' });
      return;
    }
  }
  const id = newId('cst');
  const now = new Date().toISOString();
  db.prepare(`
    INSERT INTO customers (id, plant_id, name, phone, secondary_phone, address, lat, lng, customer_type, delivery_preference, assigned_rider_id, owned_bottles, notes, status, registration_date, created_at, updated_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `).run(
    id, pid, d.name, d.phone, d.secondary_phone, d.address, d.lat ?? null, d.lng ?? null,
    d.customer_type, d.delivery_preference, d.assigned_rider_id || null, d.owned_bottles, d.notes, d.status, todayISO(), now, now
  );
  logAudit({ plantId: pid, actor: req.user!, action: 'customer.created', entityType: 'customer', entityId: id, details: { name: d.name }, ip: req.ip });
  createNotification({ plantId: pid, title: 'New Customer Registered', message: `${d.name} (${d.customer_type}) added to your plant.`, type: 'info' });
  res.status(201).json(db.prepare('SELECT * FROM customers WHERE id = ? AND plant_id = ?').get(id, pid));
});

plantRouter.put('/customers/:id', requirePermission('manage_customers'), (req, res) => {
  const parsed = customerSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid customer data' });
    return;
  }
  const d = parsed.data;
  const pid = req.plantId!;
  const info = db.prepare(`
    UPDATE customers SET
      name = ?, phone = ?, secondary_phone = ?, address = ?, lat = ?, lng = ?,
      customer_type = ?, delivery_preference = ?, assigned_rider_id = ?,
      owned_bottles = ?, notes = ?, status = ?, updated_at = ?
    WHERE id = ? AND plant_id = ?
  `).run(
    d.name, d.phone, d.secondary_phone, d.address, d.lat ?? null, d.lng ?? null,
    d.customer_type, d.delivery_preference, d.assigned_rider_id || null,
    d.owned_bottles, d.notes, d.status, new Date().toISOString(), req.params.id, pid
  );
  if (info.changes === 0) {
    res.status(404).json({ error: 'Customer not found' });
    return;
  }
  logAudit({ plantId: pid, actor: req.user!, action: 'customer.updated', entityType: 'customer', entityId: req.params.id, ip: req.ip });
  res.json(db.prepare('SELECT * FROM customers WHERE id = ? AND plant_id = ?').get(req.params.id, pid));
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
  const sales = db.prepare(`SELECT * FROM sales WHERE plant_id = ? AND customer_id = ? ORDER BY created_at DESC LIMIT 100`).all(pid, req.params.id);
  const deliveries = db.prepare(`
    SELECT d.*, r.name as rider_name FROM deliveries d LEFT JOIN riders r ON r.id = d.rider_id
    WHERE d.plant_id = ? AND d.customer_id = ? ORDER BY d.created_at DESC LIMIT 100
  `).all(pid, req.params.id);
  const payments = db.prepare(`
    SELECT * FROM payments WHERE plant_id = ? AND party_type = 'customer' AND party_id = ? ORDER BY created_at DESC LIMIT 100
  `).all(pid, req.params.id);
  res.json({ customer, sales, deliveries, payments });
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
  let sql = `SELECT * FROM sales WHERE plant_id = ? AND sale_date BETWEEN ? AND ?`;
  const params: string[] = [pid, start, end];
  if (search) {
    sql += ` AND (invoice_no LIKE ? OR customer_name LIKE ?)`;
    params.push(`%${search}%`, `%${search}%`);
  }
  sql += ` ORDER BY created_at DESC`;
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

      db.prepare(`
        INSERT INTO sales (id, plant_id, invoice_no, customer_id, customer_name, channel, water_qty, water_unit_price, water_amount, bottle_qty, bottle_unit_price, bottle_amount, delivery_charge, discount_amount, total_amount, paid_amount, due_amount, payment_method, payment_status, notes, created_by, sale_date, created_at)
        VALUES (?, ?, ?, ?, ?, 'pos', ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      `).run(
        saleId, pid, invNo, customerId, customerName,
        effectiveWaterQty, plant.water_price, waterAmount,
        effectiveBottleQty, plant.bottle_price, bottleAmount,
        d.delivery_charge, discount, totalAmount, paidAmount, dueAmount,
        d.payment_method, paymentStatus, d.notes, req.user!.id, saleDate, now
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

// ─────────────────────────────────────────────────────────────────────────────
// RIDERS & MOBILE RIDER PORTAL
// ─────────────────────────────────────────────────────────────────────────────
plantRouter.get('/riders', requirePermission('manage_riders'), (req, res) => {
  const pid = req.plantId!;
  const today = todayISO();
  const rows = db.prepare(`
    SELECT r.*, u.email as login_email, u.is_active as login_active,
      (SELECT COUNT(*) FROM deliveries d WHERE d.rider_id = r.id AND d.scheduled_date = ? AND d.status IN ('assigned', 'out_for_delivery', 'pending')) as pending_today,
      (SELECT COUNT(*) FROM deliveries d WHERE d.rider_id = r.id AND d.scheduled_date = ? AND d.status IN ('delivered', 'partially_delivered')) as completed_today,
      (SELECT COALESCE(SUM(collected_amount), 0) FROM deliveries d WHERE d.rider_id = r.id AND d.scheduled_date = ?) as cash_today
    FROM riders r
    LEFT JOIN users u ON u.id = r.user_id
    WHERE r.plant_id = ?
    ORDER BY r.created_at DESC
  `).all(today, today, today, pid);
  res.json(rows);
});

const riderSchema = z.object({
  name: z.string().trim().min(2).max(100),
  phone: z.string().trim().min(5).max(30),
  address: z.string().max(240).optional().default(''),
  cnic: z.string().max(30).optional().default(''),
  joining_date: z.string().optional(),
  salary: z.number().min(0).default(0),
  area: z.string().max(120).optional().default(''),
  status: z.enum(['active', 'inactive']).default('active'),
  login_email: z.string().trim().email().optional().or(z.literal('')),
  login_password: z.string().min(8).max(128).optional().or(z.literal('')),
});

plantRouter.post('/riders', requirePermission('manage_riders'), (req, res) => {
  const parsed = riderSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid rider details' });
    return;
  }
  const d = parsed.data;
  const pid = req.plantId!;
  const now = new Date().toISOString();

  try {
    const id = withTransaction(() => {
      let userId: string | null = null;
      if (d.login_email) {
        const email = d.login_email.toLowerCase();
        if (db.prepare('SELECT id FROM users WHERE email = ?').get(email)) {
          throw new Error('A login account with this email already exists.');
        }
        userId = newId('usr');
        const pwHash = d.login_password ? hashPassword(d.login_password) : hashPassword(newId('tmp') + Date.now());
        db.prepare(`
          INSERT INTO users (id, plant_id, name, email, phone, password_hash, role, permissions_json, is_active, created_at, updated_at)
          VALUES (?, ?, ?, ?, ?, ?, 'rider', ?, 1, ?, ?)
        `).run(userId, pid, d.name, email, d.phone, pwHash, JSON.stringify(DEFAULT_ROLE_PERMISSIONS.rider), now, now);
      }

      const riderId = newId('rdr');
      db.prepare(`
        INSERT INTO riders (id, plant_id, user_id, name, phone, address, cnic, joining_date, salary, area, status, created_at, updated_at)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      `).run(riderId, pid, userId, d.name, d.phone, d.address, d.cnic, d.joining_date || todayISO(), d.salary, d.area, d.status, now, now);
      return riderId;
    });
    logAudit({ plantId: pid, actor: req.user!, action: 'rider.created', entityType: 'rider', entityId: id, details: { name: d.name }, ip: req.ip });
    res.status(201).json(db.prepare('SELECT * FROM riders WHERE id = ? AND plant_id = ?').get(id, pid));
  } catch (err) {
    res.status(400).json({ error: (err as Error).message });
  }
});

plantRouter.put('/riders/:id', requirePermission('manage_riders'), (req, res) => {
  const parsed = riderSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid rider details' });
    return;
  }
  const d = parsed.data;
  const pid = req.plantId!;
  const info = db.prepare(`
    UPDATE riders SET name = ?, phone = ?, address = ?, cnic = ?, joining_date = ?, salary = ?, area = ?, status = ?, updated_at = ?
    WHERE id = ? AND plant_id = ?
  `).run(d.name, d.phone, d.address, d.cnic, d.joining_date || todayISO(), d.salary, d.area, d.status, new Date().toISOString(), req.params.id, pid);
  if (info.changes === 0) {
    res.status(404).json({ error: 'Rider not found' });
    return;
  }
  res.json(db.prepare('SELECT * FROM riders WHERE id = ? AND plant_id = ?').get(req.params.id, pid));
});

// Rider Portal (for logged-in riders OR plant admin inspecting rider)
plantRouter.get('/rider/portal', requirePermission('manage_deliveries'), (req, res) => {
  const pid = req.plantId!;
  const today = todayISO();
  const monthStart = `${today.slice(0, 7)}-01`;
  const rider = db.prepare(`SELECT * FROM riders WHERE plant_id = ? AND user_id = ?`).get(pid, req.user!.id) as { id: string; name: string; salary?: number; area?: string; phone?: string } | undefined;

  if (!rider) {
    res.status(404).json({ error: 'No rider profile is linked to this login account.' });
    return;
  }

  const deliveries = db.prepare(`
    SELECT d.*, c.name as customer_name, c.phone as customer_phone, c.address as customer_address, c.lat, c.lng, c.owned_bottles
    FROM deliveries d
    JOIN customers c ON c.id = d.customer_id
    WHERE d.plant_id = ? AND d.rider_id = ? AND d.scheduled_date = ?
    ORDER BY CASE d.status WHEN 'out_for_delivery' THEN 0 WHEN 'assigned' THEN 1 WHEN 'pending' THEN 2 ELSE 3 END, d.created_at ASC
  `).all(pid, rider.id, today);

  const upcomingDeliveries = db.prepare(`
    SELECT d.*, c.name as customer_name, c.phone as customer_phone, c.address as customer_address, c.lat, c.lng, c.owned_bottles
    FROM deliveries d
    JOIN customers c ON c.id = d.customer_id
    WHERE d.plant_id = ? AND d.rider_id = ? AND d.scheduled_date > ?
    ORDER BY d.scheduled_date ASC, d.created_at ASC
    LIMIT 30
  `).all(pid, rider.id, today);

  const recentCompleted = db.prepare(`
    SELECT d.id, d.order_no, d.scheduled_date, d.delivered_water_qty, d.collected_amount, d.payment_method, d.status, c.name as customer_name
    FROM deliveries d
    JOIN customers c ON c.id = d.customer_id
    WHERE d.plant_id = ? AND d.rider_id = ? AND d.status IN ('delivered', 'partially_delivered')
    ORDER BY d.updated_at DESC
    LIMIT 30
  `).all(pid, rider.id);

  const summary = db.prepare(`
    SELECT
      COUNT(*) as assigned,
      SUM(CASE WHEN status IN ('delivered', 'partially_delivered') THEN 1 ELSE 0 END) as completed,
      SUM(CASE WHEN status IN ('pending', 'assigned', 'out_for_delivery') THEN 1 ELSE 0 END) as pending,
      SUM(CASE WHEN status = 'cancelled' THEN 1 ELSE 0 END) as cancelled,
      COALESCE(SUM(collected_amount), 0) as cash_collected,
      COALESCE(SUM(MAX(0, total_amount - collected_amount)), 0) as cash_outstanding,
      COALESCE(SUM(requested_water_qty - delivered_water_qty), 0) as remaining_bottles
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
    deliveries,
    upcomingDeliveries,
    recentCompleted,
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
// DELIVERIES
// ─────────────────────────────────────────────────────────────────────────────
plantRouter.get('/deliveries', requirePermission('manage_deliveries'), (req, res) => {
  const pid = req.plantId!;
  const status = String(req.query.status || '').trim();
  const date = String(req.query.date || '').trim();
  let sql = `
    SELECT d.*, c.name as customer_name, c.phone as customer_phone, c.address as customer_address, c.lat, c.lng, c.owned_bottles,
           r.name as rider_name
    FROM deliveries d
    JOIN customers c ON c.id = d.customer_id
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
  if (status) {
    sql += ` AND d.status = ?`;
    params.push(status);
  }
  if (date && /^\d{4}-\d{2}-\d{2}$/.test(date)) {
    sql += ` AND d.scheduled_date = ?`;
    params.push(date);
  }
  sql += ` ORDER BY d.scheduled_date DESC, d.created_at DESC LIMIT 200`;
  res.json(db.prepare(sql).all(...params));
});

plantRouter.post('/deliveries', requirePermission('manage_deliveries'), (req, res) => {
  const parsed = z.object({
    customer_id: z.string().min(1),
    rider_id: z.string().nullable().optional(),
    schedule_type: z.enum(['one_time', 'daily', 'weekly', 'custom']).default('one_time'),
    scheduled_date: z.string().optional(),
    requested_water_qty: z.number().int().min(0).default(1),
    requested_bottle_qty: z.number().int().min(0).default(0),
    delivery_charge: z.number().min(0).optional(),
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
  const customer = db.prepare('SELECT id, name, assigned_rider_id FROM customers WHERE id = ? AND plant_id = ?').get(d.customer_id, pid) as {
    id: string; name: string; assigned_rider_id: string | null;
  } | undefined;
  if (!customer) {
    res.status(404).json({ error: 'Customer not found' });
    return;
  }
  const plant = db.prepare('SELECT water_price, bottle_price, delivery_charge FROM plants WHERE id = ?').get(pid) as {
    water_price: number; bottle_price: number; delivery_charge: number;
  };
  const riderId = d.rider_id !== undefined ? (d.rider_id || null) : customer.assigned_rider_id;
  if (riderId && !db.prepare('SELECT id FROM riders WHERE id = ? AND plant_id = ?').get(riderId, pid)) {
    res.status(400).json({ error: 'Selected rider not found' });
    return;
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

  db.prepare(`
    INSERT INTO deliveries (id, plant_id, order_no, customer_id, rider_id, schedule_type, scheduled_date, requested_water_qty, requested_bottle_qty, water_amount, bottle_amount, delivery_charge, total_amount, status, notes, created_by, created_at, updated_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `).run(id, pid, orderNo, customer.id, riderId, d.schedule_type, scheduledDate, d.requested_water_qty, d.requested_bottle_qty, waterAmount, bottleAmount, deliveryFee, totalAmount, status, d.notes, req.user!.id, now, now);

  createNotification({ plantId: pid, title: 'New Delivery Order', message: `${orderNo} created for ${customer.name} (${d.requested_water_qty} refills, ${d.requested_bottle_qty} new bottles).`, type: 'info' });
  logAudit({ plantId: pid, actor: req.user!, action: 'delivery.created', entityType: 'delivery', entityId: id, details: { orderNo, customer: customer.name }, ip: req.ip });
  res.status(201).json(db.prepare('SELECT * FROM deliveries WHERE id = ? AND plant_id = ?').get(id, pid));
});

plantRouter.patch('/deliveries/:id/status', requirePermission('manage_deliveries'), (req, res) => {
  const parsed = z.object({
    status: z.enum(['pending', 'assigned', 'out_for_delivery', 'delivered', 'partially_delivered', 'failed', 'cancelled']),
    rider_id: z.string().nullable().optional(),
    delivered_water_qty: z.number().int().min(0).optional(),
    delivered_bottle_qty: z.number().int().min(0).optional(),
    returned_empty_qty: z.number().int().min(0).optional(),
    collected_amount: z.number().min(0).optional(),
    payment_method: z.enum(['cash', 'bank_transfer', 'jazzcash', 'easypaisa', 'credit']).optional(),
    notes: z.string().max(400).optional(),
  }).safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid status update' });
    return;
  }
  const d = parsed.data;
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

  const plant = db.prepare('SELECT water_price, bottle_price FROM plants WHERE id = ?').get(pid) as { water_price: number; bottle_price: number };
  const now = new Date().toISOString();
  const today = todayISO();

  withTransaction(() => {
    const riderId = d.rider_id !== undefined ? (d.rider_id || null) : (order.rider_id as string | null);
    const delivWater = d.delivered_water_qty ?? (d.status === 'delivered' ? Number(order.requested_water_qty) : Number(order.delivered_water_qty || 0));
    const delivBottle = d.delivered_bottle_qty ?? (d.status === 'delivered' ? Number(order.requested_bottle_qty) : Number(order.delivered_bottle_qty || 0));
    const retEmpty = d.returned_empty_qty ?? Number(order.returned_empty_qty || 0);
    const undelivered = Math.max(0, (Number(order.requested_water_qty) + Number(order.requested_bottle_qty)) - (delivWater + delivBottle));

    const waterAmount = delivWater * Number(plant.water_price);
    const bottleAmount = delivBottle * Number(plant.bottle_price);
    const fee = Number(order.delivery_charge || 0);
    const computedTotal = d.status === 'delivered' || d.status === 'partially_delivered' ? (waterAmount + bottleAmount + fee) : Number(order.total_amount);
    const collected = d.collected_amount ?? Number(order.collected_amount || 0);
    const method = d.payment_method || String(order.payment_method || 'cash');

    let saleId = order.sale_id as string | null;

    // Auto-record real Sale + Inventory + Customer Ledger once when completed/partially delivered
    if ((d.status === 'delivered' || d.status === 'partially_delivered') && !saleId && (delivWater > 0 || delivBottle > 0)) {
      saleId = newId('sal');
      const invNo = nextInvoiceNo(pid);
      const paid = Math.min(computedTotal, Math.max(0, collected));
      const due = Math.max(0, computedTotal - paid);
      const payStatus = due === 0 ? 'paid' : paid > 0 ? 'partial' : 'credit';

      db.prepare(`
        INSERT INTO sales (id, plant_id, invoice_no, customer_id, customer_name, channel, water_qty, water_unit_price, water_amount, bottle_qty, bottle_unit_price, bottle_amount, delivery_charge, discount_amount, total_amount, paid_amount, due_amount, payment_method, payment_status, notes, created_by, sale_date, created_at)
        VALUES (?, ?, ?, ?, ?, 'delivery', ?, ?, ?, ?, ?, ?, ?, 0, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      `).run(
        saleId, pid, invNo, String(order.customer_id), String(order.customer_name),
        delivWater, plant.water_price, waterAmount,
        delivBottle, plant.bottle_price, bottleAmount,
        fee, computedTotal, paid, due, method, payStatus, `Delivery ${String(order.order_no)}`, req.user!.id, today, now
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
        status = ?, rider_id = ?, delivered_water_qty = ?, delivered_bottle_qty = ?, returned_empty_qty = ?,
        undelivered_qty = ?, total_amount = ?, collected_amount = ?, payment_method = ?,
        notes = ?, sale_id = ?, updated_at = ?
      WHERE id = ? AND plant_id = ?
    `).run(
      d.status, riderId, delivWater, delivBottle, retEmpty, undelivered,
      computedTotal, collected, method, d.notes ?? String(order.notes || ''), saleId, now, req.params.id, pid
    );
  });

  logAudit({ plantId: pid, actor: req.user!, action: `delivery.${d.status}`, entityType: 'delivery', entityId: req.params.id, ip: req.ip });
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
  let sql = `SELECT * FROM expenses WHERE plant_id = ? AND is_deleted = 0 AND expense_date BETWEEN ? AND ?`;
  const params: string[] = [pid, start, end];
  if (category) {
    sql += ` AND category = ?`;
    params.push(category);
  }
  sql += ` ORDER BY expense_date DESC, created_at DESC`;
  res.json(db.prepare(sql).all(...params));
});

const expenseSchema = z.object({
  category: z.string().trim().min(2).max(80),
  amount: z.number().positive(),
  expense_date: z.string().optional(),
  payment_method: z.enum(['cash', 'bank_transfer', 'jazzcash', 'easypaisa']).default('cash'),
  reference_no: z.string().max(80).optional().default(''),
  receipt_name: z.string().max(120).optional().default(''),
  notes: z.string().max(400).optional().default(''),
});

plantRouter.post('/expenses', requirePermission('manage_expenses'), (req, res) => {
  const parsed = expenseSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid expense' });
    return;
  }
  const d = parsed.data;
  const pid = req.plantId!;
  const eDate = d.expense_date && /^\d{4}-\d{2}-\d{2}$/.test(d.expense_date) ? d.expense_date : todayISO();
  const id = newId('exp');
  const now = new Date().toISOString();

  withTransaction(() => {
    db.prepare(`
      INSERT INTO expenses (id, plant_id, category, amount, expense_date, payment_method, reference_no, receipt_name, notes, created_by, is_deleted, created_at, updated_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0, ?, ?)
    `).run(id, pid, d.category, d.amount, eDate, d.payment_method, d.reference_no, d.receipt_name, d.notes, req.user!.id, now, now);

    recordLedgerEntry({ plantId: pid, entryDate: eDate, account: 'expense', debit: d.amount, credit: 0, description: `${d.category}: ${d.notes || d.reference_no}`, refType: 'expense', refId: id });
    recordLedgerEntry({ plantId: pid, entryDate: eDate, account: d.payment_method === 'cash' ? 'cash' : 'bank', debit: 0, credit: d.amount, description: `Expense paid (${d.category})`, refType: 'expense', refId: id });
  });

  logAudit({ plantId: pid, actor: req.user!, action: 'expense.created', entityType: 'expense', entityId: id, details: { category: d.category, amount: d.amount }, ip: req.ip });
  res.status(201).json(db.prepare('SELECT * FROM expenses WHERE id = ? AND plant_id = ?').get(id, pid));
});

plantRouter.put('/expenses/:id', requirePermission('manage_expenses'), (req, res) => {
  const parsed = expenseSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid expense' });
    return;
  }
  const d = parsed.data;
  const pid = req.plantId!;
  const info = db.prepare(`
    UPDATE expenses SET category = ?, amount = ?, expense_date = ?, payment_method = ?, reference_no = ?, notes = ?, updated_at = ?
    WHERE id = ? AND plant_id = ? AND is_deleted = 0
  `).run(d.category, d.amount, d.expense_date || todayISO(), d.payment_method, d.reference_no, d.notes, new Date().toISOString(), req.params.id, pid);
  if (info.changes === 0) {
    res.status(404).json({ error: 'Expense not found' });
    return;
  }
  logAudit({ plantId: pid, actor: req.user!, action: 'expense.updated', entityType: 'expense', entityId: req.params.id, details: d, ip: req.ip });
  res.json({ ok: true });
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

// ─────────────────────────────────────────────────────────────────────────────
// EMPLOYEES, ATTENDANCE & PAYROLL
// ─────────────────────────────────────────────────────────────────────────────
plantRouter.get('/employees', requirePermission('manage_employees'), (req, res) => {
  const pid = req.plantId!;
  const employees = db.prepare(`
    SELECT e.*, u.email as login_email, u.permissions_json, u.is_active as login_active
    FROM employees e
    LEFT JOIN users u ON u.id = e.user_id
    WHERE e.plant_id = ?
    ORDER BY e.created_at DESC
  `).all(pid) as Array<Record<string, unknown>>;

  res.json(employees.map((e) => ({
    ...e,
    permissions: (() => { try { return JSON.parse(String(e.permissions_json || '[]')); } catch { return []; } })(),
  })));
});

plantRouter.post('/employees', requirePermission('manage_employees'), (req, res) => {
  const parsed = z.object({
    name: z.string().trim().min(2).max(100),
    role: z.enum(['manager', 'accountant', 'staff', 'rider']),
    phone: z.string().trim().max(30).optional().default(''),
    salary: z.number().min(0).default(0),
    joining_date: z.string().optional(),
    notes: z.string().max(300).optional().default(''),
    create_login: z.boolean().optional().default(false),
    login_email: z.string().trim().email().optional().or(z.literal('')),
    login_password: z.string().min(8).max(128).optional().or(z.literal('')),
    permissions: z.array(z.string()).optional(),
  }).safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid employee details' });
    return;
  }
  const d = parsed.data;
  const pid = req.plantId!;
  const now = new Date().toISOString();

  try {
    const id = withTransaction(() => {
      let userId: string | null = null;
      if (d.create_login && d.login_email) {
        const email = d.login_email.toLowerCase();
        if (db.prepare('SELECT id FROM users WHERE email = ?').get(email)) {
          throw new Error('A user with this email already exists.');
        }
        userId = newId('usr');
        const safePerms = (d.permissions || DEFAULT_ROLE_PERMISSIONS[d.role]).filter((p): p is typeof ALL_PERMISSIONS[number] =>
          (ALL_PERMISSIONS as readonly string[]).includes(p)
        );
        const pwHash = d.login_password ? hashPassword(d.login_password) : hashPassword(newId('tmp') + Date.now());
        db.prepare(`
          INSERT INTO users (id, plant_id, name, email, phone, password_hash, role, permissions_json, is_active, created_at, updated_at)
          VALUES (?, ?, ?, ?, ?, ?, ?, ?, 1, ?, ?)
        `).run(userId, pid, d.name, email, d.phone, pwHash, d.role, JSON.stringify(safePerms), now, now);
      }

      const empId = newId('emp');
      db.prepare(`
        INSERT INTO employees (id, plant_id, user_id, name, role, phone, salary, joining_date, status, notes, created_at, updated_at)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'active', ?, ?, ?)
      `).run(empId, pid, userId, d.name, d.role, d.phone, d.salary, d.joining_date || todayISO(), d.notes, now, now);
      return empId;
    });
    logAudit({ plantId: pid, actor: req.user!, action: 'employee.created', entityType: 'employee', entityId: id, details: { name: d.name, role: d.role }, ip: req.ip });
    res.status(201).json({ id });
  } catch (err) {
    res.status(400).json({ error: (err as Error).message });
  }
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
  const today = todayISO();
  const now = new Date().toISOString();

  withTransaction(() => {
    db.prepare(`
      INSERT INTO salary_payments (id, plant_id, employee_id, rider_id, recipient_name, payment_type, amount, month_key, payment_method, payment_date, notes, created_by, created_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `).run(id, pid, d.employee_id || null, d.rider_id || null, d.recipient_name, d.payment_type, d.amount, d.month_key, d.payment_method, today, d.notes, req.user!.id, now);

    if (d.employee_id && d.payment_type === 'advance') {
      db.prepare('UPDATE employees SET advance_balance = advance_balance + ?, updated_at = ? WHERE id = ? AND plant_id = ?').run(d.amount, now, d.employee_id, pid);
    }

    recordLedgerEntry({ plantId: pid, entryDate: today, account: 'salary', debit: d.amount, credit: 0, description: `${d.payment_type} — ${d.recipient_name} (${d.month_key})`, refType: 'salary', refId: id });
    recordLedgerEntry({ plantId: pid, entryDate: today, account: d.payment_method === 'cash' ? 'cash' : 'bank', debit: 0, credit: d.amount, description: `Paid ${d.recipient_name}`, refType: 'salary', refId: id });
  });

  logAudit({ plantId: pid, actor: req.user!, action: 'salary.paid', entityType: 'salary', entityId: id, details: d, ip: req.ip });
  res.status(201).json({ id });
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

  const acctSum = (account: string) => db.prepare(`
    SELECT COALESCE(SUM(debit), 0) as d, COALESCE(SUM(credit), 0) as c FROM ledger_entries WHERE plant_id = ? AND account = ?
  `).get(pid, account) as { d: number; c: number };

  const cashAcct = acctSum('cash');
  const bankAcct = acctSum('bank');
  const receivables = db.prepare(`SELECT COALESCE(SUM(outstanding_balance), 0) as t FROM customers WHERE plant_id = ?`).get(pid) as { t: number };
  const payables = db.prepare(`SELECT COALESCE(SUM(balance), 0) as t FROM suppliers WHERE plant_id = ?`).get(pid) as { t: number };

  const periodRev = db.prepare(`
    SELECT
      COALESCE(SUM(CASE WHEN account = 'revenue_water' THEN credit ELSE 0 END), 0) as water,
      COALESCE(SUM(CASE WHEN account = 'revenue_bottle' THEN credit ELSE 0 END), 0) as bottles,
      COALESCE(SUM(CASE WHEN account = 'revenue_delivery' THEN credit ELSE 0 END), 0) as delivery,
      COALESCE(SUM(CASE WHEN account = 'expense' THEN debit ELSE 0 END), 0) as expenses,
      COALESCE(SUM(CASE WHEN account = 'salary' THEN debit ELSE 0 END), 0) as salaries
    FROM ledger_entries WHERE plant_id = ? AND entry_date BETWEEN ? AND ?
  `).get(pid, start, end) as { water: number; bottles: number; delivery: number; expenses: number; salaries: number };

  const totalIncome = Number(periodRev.water) + Number(periodRev.bottles) + Number(periodRev.delivery);
  const totalOutflow = Number(periodRev.expenses) + Number(periodRev.salaries);

  const ledger = db.prepare(`
    SELECT * FROM ledger_entries WHERE plant_id = ? AND entry_date BETWEEN ? AND ? ORDER BY entry_date DESC, created_at DESC LIMIT 200
  `).all(pid, start, end);

  const closings = db.prepare(`SELECT * FROM daily_closings WHERE plant_id = ? ORDER BY closing_date DESC LIMIT 30`).all(pid);

  res.json({
    range: { start, end },
    balances: {
      cashInHand: Number(cashAcct.d) - Number(cashAcct.c),
      bankBalance: Number(bankAcct.d) - Number(bankAcct.c),
      customerReceivables: Number(receivables.t),
      supplierPayables: Number(payables.t),
    },
    pnl: {
      waterRevenue: Number(periodRev.water),
      bottleRevenue: Number(periodRev.bottles),
      deliveryRevenue: Number(periodRev.delivery),
      totalIncome,
      operatingExpenses: Number(periodRev.expenses),
      salaries: Number(periodRev.salaries),
      totalCosts: totalOutflow,
      netProfit: totalIncome - totalOutflow,
    },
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
      title = 'Profit & Loss Report';
      const s = db.prepare(`SELECT COALESCE(SUM(water_amount),0) as water, COALESCE(SUM(bottle_amount),0) as bottles, COALESCE(SUM(delivery_charge),0) as delivery, COALESCE(SUM(discount_amount),0) as discounts FROM sales WHERE plant_id = ? AND sale_date BETWEEN ? AND ?`).get(pid, start, end) as Record<string, number>;
      const e = db.prepare(`SELECT COALESCE(SUM(amount),0) as t FROM expenses WHERE plant_id = ? AND is_deleted = 0 AND expense_date BETWEEN ? AND ?`).get(pid, start, end) as { t: number };
      const sal = db.prepare(`SELECT COALESCE(SUM(amount),0) as t FROM salary_payments WHERE plant_id = ? AND payment_date BETWEEN ? AND ?`).get(pid, start, end) as { t: number };
      const rev = (s.water || 0) + (s.bottles || 0) + (s.delivery || 0) - (s.discounts || 0);
      const cost = (e.t || 0) + (sal.t || 0);
      rows = [
        { line_item: 'Water Refill Revenue', amount: s.water || 0 },
        { line_item: 'New Bottle Sales Revenue', amount: s.bottles || 0 },
        { line_item: 'Delivery Charges', amount: s.delivery || 0 },
        { line_item: 'Discounts Granted', amount: -(s.discounts || 0) },
        { line_item: 'Total Net Revenue', amount: rev },
        { line_item: 'Operating Expenses', amount: -(e.t || 0) },
        { line_item: 'Staff & Rider Salaries', amount: -(sal.t || 0) },
        { line_item: 'Net Profit / (Loss)', amount: rev - cost },
      ];
      break;
    }
    case 'customers':
      title = 'Customer Report';
      rows = db.prepare(`SELECT name, phone, customer_type, owned_bottles, total_water_purchased, total_bottles_purchased, total_payments, outstanding_balance, status FROM customers WHERE plant_id = ? ORDER BY name ASC`).all(pid);
      break;
    case 'rider_performance':
      title = 'Rider Performance Report';
      rows = db.prepare(`SELECT r.name, r.area, COUNT(d.id) as total_orders, SUM(CASE WHEN d.status IN ('delivered','partially_delivered') THEN 1 ELSE 0 END) as completed, SUM(d.delivered_water_qty) as water_delivered, SUM(d.collected_amount) as cash_collected FROM riders r LEFT JOIN deliveries d ON d.rider_id = r.id AND d.scheduled_date BETWEEN ? AND ? WHERE r.plant_id = ? GROUP BY r.id`).all(start, end, pid);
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

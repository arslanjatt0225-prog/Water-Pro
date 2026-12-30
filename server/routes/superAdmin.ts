import { Router } from 'express';
import { z } from 'zod';
import { db, newId, withTransaction } from '../db.ts';
import { authenticate, DEFAULT_ROLE_PERMISSIONS, hashPassword, requireSuperAdmin } from '../auth.ts';
import { addDaysISO, calculateSubscription, createNotification, findUserByPhone, generateTempPassword, getIntegrationStatus, logAudit, normalizeEmail, normalizePhone, resolveDateRange, todayISO } from '../utils.ts';
import { createPasswordResetToken } from './auth.ts';

export const superAdminRouter = Router();

superAdminRouter.use(authenticate, requireSuperAdmin);

// Dashboard stats & analytics
superAdminRouter.get('/dashboard', (_req, res) => {
  const today = todayISO();
  const monthStart = `${today.slice(0, 7)}-01`;
  const yearStart = `${today.slice(0, 4)}-01-01`;
  const in14Days = addDaysISO(today, 14);

  const plantStats = db.prepare(`
    SELECT
      COUNT(*) as total,
      SUM(CASE WHEN status = 'active' THEN 1 ELSE 0 END) as active,
      SUM(CASE WHEN status = 'suspended' THEN 1 ELSE 0 END) as suspended,
      SUM(CASE WHEN created_at >= ? THEN 1 ELSE 0 END) as newThisMonth
    FROM plants
  `).get(monthStart) as { total: number; active: number; suspended: number; newThisMonth: number };

  const subStats = db.prepare(`
    SELECT
      SUM(CASE WHEN status = 'expired' THEN 1 ELSE 0 END) as expired,
      SUM(CASE WHEN status = 'trial' THEN 1 ELSE 0 END) as trial,
      SUM(CASE WHEN status IN ('active', 'trial') AND end_date BETWEEN ? AND ? THEN 1 ELSE 0 END) as renewalsSoon
    FROM subscriptions
  `).get(today, in14Days) as { expired: number; trial: number; renewalsSoon: number };

  const userCount = db.prepare(`SELECT COUNT(*) as c FROM users`).get() as { c: number };
  const riderCount = db.prepare(`SELECT COUNT(*) as c FROM employees WHERE designation IN ('Rider', 'Delivery Staff') AND status = 'active'`).get() as { c: number };
  const deliveryCount = db.prepare(`SELECT COUNT(*) as c FROM deliveries`).get() as { c: number };
  const salesOrderCount = db.prepare(`SELECT COUNT(*) as c FROM sales`).get() as { c: number };
  const pausedCount = db.prepare(`SELECT COUNT(*) as c FROM plants WHERE status = 'paused'`).get() as { c: number };

  const monthlyRev = db.prepare(`
    SELECT COALESCE(SUM(amount), 0) as total FROM subscription_payments WHERE status = 'paid' AND payment_date >= ?
  `).get(monthStart) as { total: number };

  const yearlyRev = db.prepare(`
    SELECT COALESCE(SUM(amount), 0) as total FROM subscription_payments WHERE status = 'paid' AND payment_date >= ?
  `).get(yearStart) as { total: number };

  const pendingPayments = db.prepare(`
    SELECT COALESCE(SUM(amount), 0) as total, COUNT(*) as count FROM subscription_payments WHERE status = 'pending'
  `).get() as { total: number; count: number };

  const planDistribution = db.prepare(`
    SELECT pl.name, pl.code, COUNT(s.id) as count
    FROM plans pl
    LEFT JOIN subscriptions s ON s.plan_id = pl.id
    GROUP BY pl.id
    ORDER BY pl.monthly_price ASC
  `).all();

  const statusDistribution = [
    { name: 'Active Plants', value: Number(plantStats.active || 0), color: '#16A34A' },
    { name: 'Suspended', value: Number(plantStats.suspended || 0), color: '#F97316' },
    { name: 'Trial', value: Number(subStats.trial || 0), color: '#0077FF' },
    { name: 'Paused', value: Number(pausedCount.c || 0), color: '#06B6D4' },
    { name: 'Expired', value: Number(subStats.expired || 0), color: '#EF4444' },
  ];

  // Last 6 months series
  const months: Array<{ monthKey: string; label: string; revenue: number; registrations: number; renewals: number; orders: number }> = [];
  const now = new Date();
  for (let i = 5; i >= 0; i--) {
    const d = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - i, 1));
    const key = d.toISOString().slice(0, 7);
    const label = d.toLocaleString('en-US', { month: 'short', timeZone: 'UTC' });
    const rev = db.prepare(`
      SELECT COALESCE(SUM(amount), 0) as total FROM subscription_payments WHERE status = 'paid' AND substr(payment_date, 1, 7) = ?
    `).get(key) as { total: number };
    const reg = db.prepare(`
      SELECT COUNT(*) as c FROM plants WHERE substr(created_at, 1, 7) = ?
    `).get(key) as { c: number };
    const ren = db.prepare(`
      SELECT COUNT(*) as c FROM subscription_history WHERE action IN ('renewed', 'extended', 'plan_changed') AND substr(created_at, 1, 7) = ?
    `).get(key) as { c: number };
    const delivOrd = db.prepare(`
      SELECT COUNT(*) as c FROM deliveries WHERE substr(scheduled_date, 1, 7) = ?
    `).get(key) as { c: number };
    const saleOrd = db.prepare(`
      SELECT COUNT(*) as c FROM sales WHERE substr(sale_date, 1, 7) = ?
    `).get(key) as { c: number };
    months.push({
      monthKey: key,
      label,
      revenue: Number(rev.total || 0),
      registrations: Number(reg.c || 0),
      renewals: Number(ren.c || 0),
      orders: Number(delivOrd.c || 0) + Number(saleOrd.c || 0),
    });
  }

  const recentPlants = db.prepare(`
    SELECT p.id, p.name, p.city, p.status, p.created_at, s.status as sub_status, s.end_date, pl.name as plan_name
    FROM plants p
    LEFT JOIN subscriptions s ON s.plant_id = p.id
    LEFT JOIN plans pl ON pl.id = s.plan_id
    ORDER BY p.created_at DESC
    LIMIT 6
  `).all();

  const recentPayments = db.prepare(`
    SELECT sp.id, sp.amount, sp.payment_method, sp.status, sp.payment_date, p.name as plant_name
    FROM subscription_payments sp
    JOIN plants p ON p.id = sp.plant_id
    ORDER BY sp.created_at DESC
    LIMIT 6
  `).all();

  const totalPlantsNum = Number(plantStats.total || 0);
  const activePlantsNum = Number(plantStats.active || 0);
  const activeRatePct = totalPlantsNum > 0 ? Math.round((activePlantsNum / totalPlantsNum) * 100) : 0;

  res.json({
    stats: {
      totalPlants: totalPlantsNum,
      activePlants: activePlantsNum,
      suspendedPlants: Number(plantStats.suspended || 0),
      pausedPlants: Number(pausedCount.c || 0),
      expiredSubscriptions: Number(subStats.expired || 0),
      trialAccounts: Number(subStats.trial || 0),
      totalUsers: Number(userCount.c || 0),
      totalRiders: Number(riderCount.c || 0),
      totalDeliveries: Number(deliveryCount.c || 0),
      totalSalesOrders: Number(salesOrderCount.c || 0),
      totalOrders: Number(deliveryCount.c || 0) + Number(salesOrderCount.c || 0),
      activeRatePct,
      monthlyRevenue: Number(monthlyRev.total || 0),
      yearlyRevenue: Number(yearlyRev.total || 0),
      pendingPaymentsAmount: Number(pendingPayments.total || 0),
      pendingPaymentsCount: Number(pendingPayments.count || 0),
      upcomingRenewals: Number(subStats.renewalsSoon || 0),
      newRegistrations: Number(plantStats.newThisMonth || 0),
    },
    charts: {
      monthlySeries: months,
      planDistribution,
      statusDistribution,
    },
    recentPlants,
    recentPayments,
  });
});

// Read-only cross-plant riders directory
superAdminRouter.get('/riders', (req, res) => {
  const search = String(req.query.search || '').trim();
  let sql = `
    SELECT r.id, r.name, r.phone, r.area, r.status, r.joining_date, r.salary,
           p.name as plant_name, p.city as plant_city,
           (SELECT COUNT(*) FROM deliveries d WHERE d.rider_id = r.id) as total_deliveries,
           (SELECT COUNT(*) FROM deliveries d WHERE d.rider_id = r.id AND d.status IN ('delivered', 'partially_delivered')) as completed_deliveries
    FROM riders r
    JOIN plants p ON p.id = r.plant_id
    WHERE 1=1
  `;
  const params: string[] = [];
  if (search) {
    const like = `%${search}%`;
    sql += ` AND (r.name LIKE ? OR r.phone LIKE ? OR r.area LIKE ? OR p.name LIKE ?)`;
    params.push(like, like, like, like);
  }
  sql += ` ORDER BY r.created_at DESC LIMIT 200`;
  res.json(db.prepare(sql).all(...params));
});

// Read-only cross-plant orders directory
superAdminRouter.get('/orders', (req, res) => {
  const search = String(req.query.search || '').trim();
  let sql = `
    SELECT d.id, d.order_no, d.scheduled_date, d.requested_water_qty, d.requested_bottle_qty,
           d.total_amount, d.collected_amount, d.status, d.payment_method,
           p.name as plant_name, c.name as customer_name, r.name as rider_name
    FROM deliveries d
    JOIN plants p ON p.id = d.plant_id
    JOIN customers c ON c.id = d.customer_id
    LEFT JOIN riders r ON r.id = d.rider_id
    WHERE 1=1
  `;
  const params: string[] = [];
  if (search) {
    const like = `%${search}%`;
    sql += ` AND (d.order_no LIKE ? OR c.name LIKE ? OR p.name LIKE ? OR r.name LIKE ?)`;
    params.push(like, like, like, like);
  }
  sql += ` ORDER BY d.created_at DESC LIMIT 200`;
  res.json(db.prepare(sql).all(...params));
});

// Plans CRUD
superAdminRouter.get('/plans', (_req, res) => {
  const rows = db.prepare('SELECT * FROM plans ORDER BY monthly_price ASC').all() as Array<Record<string, unknown>>;
  res.json(rows.map((p) => ({
    ...p,
    features: (() => { try { return JSON.parse(String(p.features_json || '[]')); } catch { return []; } })(),
  })));
});

superAdminRouter.put('/plans/:id', (req, res) => {
  const parsed = z.object({
    name: z.string().trim().min(2).max(60),
    description: z.string().trim().max(300).optional().default(''),
    monthly_price: z.number().min(0),
    yearly_price: z.number().min(0),
    yearly_discount_pct: z.number().min(0).max(100),
    trial_days: z.number().int().min(0).max(90),
    max_customers: z.number().int().min(1),
    max_riders: z.number().int().min(1),
    max_staff: z.number().int().min(1),
    features: z.array(z.string()).optional(),
  }).safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid plan configuration' });
    return;
  }
  const existing = db.prepare('SELECT * FROM plans WHERE id = ?').get(req.params.id);
  if (!existing) {
    res.status(404).json({ error: 'Plan not found' });
    return;
  }
  const d = parsed.data;
  db.prepare(`
    UPDATE plans SET name = ?, description = ?, monthly_price = ?, yearly_price = ?, yearly_discount_pct = ?,
      trial_days = ?, max_customers = ?, max_riders = ?, max_staff = ?, features_json = ?, updated_at = ?
    WHERE id = ?
  `).run(
    d.name, d.description, d.monthly_price, d.yearly_price, d.yearly_discount_pct,
    d.trial_days, d.max_customers, d.max_riders, d.max_staff,
    d.features ? JSON.stringify(d.features) : String((existing as Record<string, unknown>).features_json || '[]'),
    new Date().toISOString(),
    req.params.id
  );
  logAudit({ plantId: null, actor: req.user!, action: 'plan.updated', entityType: 'plan', entityId: req.params.id, details: d, ip: req.ip });
  res.json(db.prepare('SELECT * FROM plans WHERE id = ?').get(req.params.id));
});

// Plants CRUD
superAdminRouter.get('/plants', (req, res) => {
  const search = String(req.query.search || '').trim();
  const status = String(req.query.status || '').trim();

  let sql = `
    SELECT p.*, s.id as subscription_id, s.plan_id, s.billing_cycle, s.status as sub_status,
           s.start_date, s.end_date, s.next_renewal_date, s.original_price, s.discount_amount, s.final_amount,
           s.discount_type, s.discount_value, s.grace_days,
           pl.name as plan_name, pl.code as plan_code,
           (SELECT COUNT(*) FROM customers c WHERE c.plant_id = p.id) as customer_count,
           (SELECT COUNT(*) FROM riders r WHERE r.plant_id = p.id) as rider_count,
           (SELECT COALESCE(SUM(total_amount), 0) FROM sales sl WHERE sl.plant_id = p.id AND sl.status != 'cancelled') as total_sales
    FROM plants p
    LEFT JOIN subscriptions s ON s.plant_id = p.id
    LEFT JOIN plans pl ON pl.id = s.plan_id
    WHERE 1=1
  `;
  const params: Array<string | number> = [];
  if (search) {
    sql += ` AND (p.name LIKE ? OR p.owner_name LIKE ? OR p.admin_email LIKE ? OR p.city LIKE ? OR p.phone LIKE ?)`;
    const like = `%${search}%`;
    params.push(like, like, like, like, like);
  }
  if (status === 'suspended' || status === 'active' || status === 'paused') {
    sql += ` AND p.status = ?`;
    params.push(status);
  } else if (status === 'trial' || status === 'expired') {
    sql += ` AND s.status = ?`;
    params.push(status);
  }
  sql += ` ORDER BY p.created_at DESC`;
  res.json(db.prepare(sql).all(...params));
});

const createPlantSchema = z.object({
  name: z.string().trim().min(2).max(120),
  owner_name: z.string().trim().min(2).max(100),
  admin_email: z.string().trim().email(),
  admin_password: z.string().min(8).max(128).optional(),
  phone: z.string().trim().min(5).max(30),
  address: z.string().trim().max(240).optional().default(''),
  city: z.string().trim().min(2).max(80),
  plan_id: z.string().min(1),
  billing_cycle: z.enum(['monthly', 'yearly']).default('monthly'),
  duration_days: z.number().int().min(1).max(1095).optional(),
  account_status: z.enum(['active', 'suspended', 'paused']).optional().default('active'),
  is_trial: z.boolean().optional().default(false),
  trial_days: z.number().int().min(1).max(60).optional().default(7),
  start_date: z.string().optional(),
  discount_type: z.enum(['none', 'percentage', 'fixed']).optional().default('none'),
  discount_value: z.number().min(0).optional().default(0),
  record_payment: z.boolean().optional().default(false),
  payment_method: z.string().optional().default('bank_transfer'),
  notes: z.string().max(400).optional().default(''),
});

superAdminRouter.post('/plants', (req, res) => {
  const parsed = createPlantSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid plant details' });
    return;
  }
  const d = parsed.data;
  const email = normalizeEmail(d.admin_email);
  const normPhone = normalizePhone(d.phone);
  if (normPhone.length < 7) {
    res.status(400).json({ error: 'Please enter a valid mobile number (at least 7 digits).' });
    return;
  }
  if (db.prepare('SELECT id FROM users WHERE LOWER(email) = ?').get(email)) {
    res.status(409).json({ error: 'An account with this admin email already exists.' });
    return;
  }
  if (findUserByPhone(normPhone)) {
    res.status(409).json({ error: 'An account with this mobile number already exists.' });
    return;
  }
  const plan = db.prepare('SELECT * FROM plans WHERE id = ?').get(d.plan_id) as {
    id: string; name: string; monthly_price: number; yearly_price: number; trial_days: number;
  } | undefined;
  if (!plan) {
    res.status(400).json({ error: 'Selected pricing plan not found' });
    return;
  }

  // Always generate a unique, unpredictable temporary password when not manually supplied; require password change on first login.
  const generatedTempPassword = d.admin_password ? null : generateTempPassword();
  const initialPasswordPlain = d.admin_password || generatedTempPassword!;
  const initialPasswordHash = hashPassword(initialPasswordPlain);
  const mustChange = 1;
  const settings = db.prepare('SELECT default_grace_days FROM platform_settings WHERE id = 1').get() as { default_grace_days: number } | undefined;

  const created = withTransaction(() => {
    const now = new Date().toISOString();
    const plantId = newId('plt');
    const userId = newId('usr');
    const subId = newId('sub');

    db.prepare(`
      INSERT INTO plants (id, name, owner_name, admin_email, phone, address, city, status, created_at, updated_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `).run(plantId, d.name, d.owner_name, email, normPhone, d.address, d.city, d.account_status, now, now);

    db.prepare(`
      INSERT INTO inventory (plant_id, opening_stock, new_bottle_stock, sold_bottles, filled_bottles, empty_plant_bottles, damaged_bottles, missing_bottles, updated_at)
      VALUES (?, 0, 0, 0, 0, 0, 0, 0, ?)
    `).run(plantId, now);

    db.prepare(`
      INSERT INTO users (id, plant_id, name, email, phone, password_hash, role, permissions_json, is_active, must_change_password, created_at, updated_at)
      VALUES (?, ?, ?, ?, ?, ?, 'plant_admin', ?, 1, ?, ?, ?)
    `).run(userId, plantId, d.owner_name, email, normPhone, initialPasswordHash, JSON.stringify(DEFAULT_ROLE_PERMISSIONS.plant_admin), mustChange, now, now);

    const calc = calculateSubscription({
      monthlyPrice: plan.monthly_price,
      yearlyPrice: plan.yearly_price,
      billingCycle: d.billing_cycle,
      isTrial: d.is_trial,
      trialDays: d.trial_days || plan.trial_days,
      startDate: d.start_date,
      discountType: d.discount_type,
      discountValue: d.discount_value,
    });

    const endDate = d.duration_days && !d.is_trial
      ? addDaysISO(calc.startDate, d.duration_days)
      : calc.endDate;

    const subStatus = d.account_status === 'suspended'
      ? 'suspended'
      : d.account_status === 'paused'
      ? 'paused'
      : d.is_trial
      ? 'trial'
      : 'active';

    db.prepare(`
      INSERT INTO subscriptions (id, plant_id, plan_id, billing_cycle, status, start_date, end_date, next_renewal_date, grace_days, original_price, discount_type, discount_value, discount_amount, final_amount, notes, created_at, updated_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `).run(
      subId, plantId, plan.id, d.billing_cycle, subStatus, calc.startDate, endDate, endDate,
      settings?.default_grace_days || 3, calc.originalPrice, d.discount_type, d.discount_value,
      calc.discountAmount, calc.finalAmount, d.notes, now, now
    );

    db.prepare(`
      INSERT INTO subscription_history (id, plant_id, subscription_id, action, previous_plan, new_plan, previous_end_date, new_end_date, previous_status, new_status, amount, discount_amount, notes, actor_id, actor_name, created_at)
      VALUES (?, ?, ?, ?, NULL, ?, NULL, ?, NULL, ?, ?, ?, ?, ?, ?, ?)
    `).run(newId('sh'), plantId, subId, d.is_trial ? 'trial_started' : 'created', plan.name, endDate, subStatus, calc.finalAmount, calc.discountAmount, d.notes || 'Created by Super Admin', req.user!.id, req.user!.name, now);

    if (!d.is_trial && d.record_payment && calc.finalAmount > 0) {
      db.prepare(`
        INSERT INTO subscription_payments (id, plant_id, subscription_id, amount, payment_method, status, period_start, period_end, notes, payment_date, created_by, created_at)
        VALUES (?, ?, ?, ?, ?, 'paid', ?, ?, 'Initial subscription payment', ?, ?, ?)
      `).run(newId('sp'), plantId, subId, calc.finalAmount, d.payment_method, calc.startDate, endDate, todayISO(), req.user!.id, now);
    }

    return { plantId, userId, subId };
  });

  // Never log plaintext passwords in audit logs or console!
  logAudit({
    plantId: created.plantId,
    actor: req.user!,
    action: 'plant.created',
    entityType: 'plant',
    entityId: created.plantId,
    details: { name: d.name, plan: plan.name, cycle: d.billing_cycle, account_status: d.account_status },
    ip: req.ip,
  });

  res.status(201).json({
    id: created.plantId,
    adminEmail: email,
    tempPassword: generatedTempPassword,
    mustChangePassword: true,
    message: generatedTempPassword
      ? 'Plant created with a unique temporary password. Share it once securely with the Plant Admin — they will be required to change it on first login.'
      : 'Plant created and admin account initialized (password change required on first login).',
  });
});

superAdminRouter.get('/plants/:id', (req, res) => {
  const plant = db.prepare('SELECT * FROM plants WHERE id = ?').get(req.params.id);
  if (!plant) {
    res.status(404).json({ error: 'Plant not found' });
    return;
  }
  const subscription = db.prepare(`
    SELECT s.*, pl.name as plan_name, pl.code as plan_code
    FROM subscriptions s JOIN plans pl ON pl.id = s.plan_id WHERE s.plant_id = ?
  `).get(req.params.id);
  const admins = db.prepare(`
    SELECT id, name, email, phone, role, is_active, last_login_at, created_at
    FROM users WHERE plant_id = ? AND role = 'plant_admin'
  `).all(req.params.id);
  const history = db.prepare(`
    SELECT * FROM subscription_history WHERE plant_id = ? ORDER BY created_at DESC LIMIT 50
  `).all(req.params.id);
  const payments = db.prepare(`
    SELECT * FROM subscription_payments WHERE plant_id = ? ORDER BY created_at DESC LIMIT 50
  `).all(req.params.id);
  const activity = db.prepare(`
    SELECT
      (SELECT COUNT(*) FROM customers WHERE plant_id = ?) as customers,
      (SELECT COUNT(*) FROM riders WHERE plant_id = ?) as riders,
      (SELECT COUNT(*) FROM employees WHERE plant_id = ?) as employees,
      (SELECT COUNT(*) FROM sales WHERE plant_id = ? AND status != 'cancelled') as sales_count,
      (SELECT COALESCE(SUM(total_amount), 0) FROM sales WHERE plant_id = ? AND status != 'cancelled') as sales_total,
      (SELECT COUNT(*) FROM deliveries WHERE plant_id = ?) as deliveries_count
  `).get(req.params.id, req.params.id, req.params.id, req.params.id, req.params.id, req.params.id);

  res.json({ plant, subscription, admins, history, payments, activity });
});

superAdminRouter.put('/plants/:id', (req, res) => {
  const parsed = z.object({
    name: z.string().trim().min(2).max(120),
    owner_name: z.string().trim().min(2).max(100),
    phone: z.string().trim().min(5).max(30),
    address: z.string().trim().max(240).optional().default(''),
    city: z.string().trim().min(2).max(80),
  }).safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid details' });
    return;
  }
  const d = parsed.data;
  const normPhone = normalizePhone(d.phone);
  if (normPhone.length < 7) {
    res.status(400).json({ error: 'Please enter a valid mobile number (at least 7 digits).' });
    return;
  }
  const existingPlant = db.prepare('SELECT id FROM plants WHERE id = ?').get(req.params.id);
  if (!existingPlant) {
    res.status(404).json({ error: 'Plant not found' });
    return;
  }
  const adminUser = db.prepare(`SELECT id FROM users WHERE plant_id = ? AND role = 'plant_admin' LIMIT 1`).get(req.params.id) as { id: string } | undefined;
  if (adminUser && findUserByPhone(normPhone, adminUser.id)) {
    res.status(409).json({ error: 'This mobile number is already linked to another login account.' });
    return;
  }
  const now = new Date().toISOString();
  withTransaction(() => {
    db.prepare(`
      UPDATE plants SET name = ?, owner_name = ?, phone = ?, address = ?, city = ?, updated_at = ? WHERE id = ?
    `).run(d.name, d.owner_name, normPhone, d.address, d.city, now, req.params.id);
    if (adminUser) {
      db.prepare(`UPDATE users SET name = ?, phone = ?, updated_at = ? WHERE id = ?`).run(d.owner_name, normPhone, now, adminUser.id);
    }
  });
  logAudit({ plantId: req.params.id, actor: req.user!, action: 'plant.updated', entityType: 'plant', entityId: req.params.id, details: { ...d, phone: normPhone }, ip: req.ip });
  res.json(db.prepare('SELECT * FROM plants WHERE id = ?').get(req.params.id));
});

superAdminRouter.patch('/plants/:id/status', (req, res) => {
  const parsed = z.object({
    status: z.enum(['active', 'suspended', 'paused']),
    reason: z.string().max(300).optional().default(''),
  }).safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid status' });
    return;
  }
  const plant = db.prepare('SELECT * FROM plants WHERE id = ?').get(req.params.id) as { id: string; status: string; name: string } | undefined;
  if (!plant) {
    res.status(404).json({ error: 'Plant not found' });
    return;
  }
  const now = new Date().toISOString();
  withTransaction(() => {
    db.prepare('UPDATE plants SET status = ?, updated_at = ? WHERE id = ?').run(parsed.data.status, now, plant.id);
    const sub = db.prepare('SELECT * FROM subscriptions WHERE plant_id = ?').get(plant.id) as { id: string; status: string; end_date: string } | undefined;
    if (sub) {
      const nextSubStatus = parsed.data.status === 'suspended' ? 'suspended'
        : parsed.data.status === 'paused' ? 'paused'
        : (sub.end_date >= todayISO() ? (sub.status === 'trial' ? 'trial' : 'active') : 'expired');
      db.prepare('UPDATE subscriptions SET status = ?, updated_at = ? WHERE id = ?').run(nextSubStatus, now, sub.id);
      db.prepare(`
        INSERT INTO subscription_history (id, plant_id, subscription_id, action, previous_status, new_status, notes, actor_id, actor_name, created_at)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      `).run(newId('sh'), plant.id, sub.id, `plant_${parsed.data.status}`, sub.status, nextSubStatus, parsed.data.reason, req.user!.id, req.user!.name, now);
    }
  });
  logAudit({ plantId: plant.id, actor: req.user!, action: `plant.${parsed.data.status}`, entityType: 'plant', entityId: plant.id, details: { reason: parsed.data.reason }, ip: req.ip });
  res.json({ ok: true });
});

// Plant Admin accounts management
superAdminRouter.get('/plant-admins', (_req, res) => {
  const rows = db.prepare(`
    SELECT u.id, u.plant_id, u.name, u.email, u.phone, u.is_active, u.last_login_at, u.created_at,
           p.name as plant_name, p.city as plant_city, p.status as plant_status
    FROM users u
    LEFT JOIN plants p ON p.id = u.plant_id
    WHERE u.role = 'plant_admin'
    ORDER BY u.created_at DESC
  `).all();
  res.json(rows);
});

superAdminRouter.patch('/users/:id/toggle-active', (req, res) => {
  const user = db.prepare(`SELECT id, plant_id, role, is_active, name FROM users WHERE id = ?`).get(req.params.id) as {
    id: string; plant_id: string | null; role: string; is_active: number; name: string;
  } | undefined;
  if (!user || user.role === 'super_admin') {
    res.status(404).json({ error: 'Account not found' });
    return;
  }
  const next = user.is_active === 1 ? 0 : 1;
  const now = new Date().toISOString();
  db.prepare('UPDATE users SET is_active = ?, updated_at = ? WHERE id = ?').run(next, now, user.id);
  if (next === 0) {
    db.prepare('UPDATE sessions SET revoked_at = ? WHERE user_id = ?').run(now, user.id);
  }
  logAudit({ plantId: user.plant_id, actor: req.user!, action: next ? 'user.activated' : 'user.deactivated', entityType: 'user', entityId: user.id, ip: req.ip });
  res.json({ ok: true, is_active: next });
});

superAdminRouter.patch('/plants/:id/admin-email', (req, res) => {
  const parsed = z.object({
    email: z.string().trim().email().max(160),
  }).safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Enter a valid email address.' });
    return;
  }
  const newEmail = normalizeEmail(parsed.data.email);
  const plant = db.prepare('SELECT id, admin_email FROM plants WHERE id = ?').get(req.params.id) as { id: string; admin_email: string } | undefined;
  if (!plant) {
    res.status(404).json({ error: 'Plant not found' });
    return;
  }
  const adminUser = db.prepare(`SELECT id, email FROM users WHERE plant_id = ? AND role = 'plant_admin' LIMIT 1`).get(plant.id) as { id: string; email: string } | undefined;
  if (!adminUser) {
    res.status(404).json({ error: 'Plant Admin user not found' });
    return;
  }
  const dup = db.prepare(`SELECT id FROM users WHERE LOWER(email) = ? AND id != ?`).get(newEmail, adminUser.id);
  if (dup) {
    res.status(409).json({ error: 'This email address is already in use by another account.' });
    return;
  }
  const now = new Date().toISOString();
  withTransaction(() => {
    db.prepare('UPDATE plants SET admin_email = ?, updated_at = ? WHERE id = ?').run(newEmail, now, plant.id);
    db.prepare('UPDATE users SET email = ?, updated_at = ? WHERE id = ?').run(newEmail, now, adminUser.id);
    db.prepare('UPDATE sessions SET revoked_at = ? WHERE user_id = ?').run(now, adminUser.id);
  });
  logAudit({ plantId: plant.id, actor: req.user!, action: 'plant.admin_email_changed', entityType: 'plant', entityId: plant.id, details: { from: adminUser.email, to: newEmail }, ip: req.ip });
  res.json({ ok: true, email: newEmail });
});

superAdminRouter.post('/users/:id/reset-password', (req, res) => {
  const user = db.prepare(`SELECT id, plant_id, email, name FROM users WHERE id = ? AND role != 'super_admin'`).get(req.params.id) as {
    id: string; plant_id: string | null; email: string; name: string;
  } | undefined;
  if (!user) {
    res.status(404).json({ error: 'Account not found' });
    return;
  }
  const tempPassword = generateTempPassword();
  const now = new Date().toISOString();
  withTransaction(() => {
    db.prepare('UPDATE users SET password_hash = ?, must_change_password = 1, updated_at = ? WHERE id = ?').run(
      hashPassword(tempPassword),
      now,
      user.id
    );
    db.prepare('UPDATE sessions SET revoked_at = ? WHERE user_id = ?').run(now, user.id);
  });
  logAudit({ plantId: user.plant_id, actor: req.user!, action: 'user.temp_password_issued', entityType: 'user', entityId: user.id, ip: req.ip });
  res.json({ ok: true, email: user.email, name: user.name, tempPassword, mustChangePassword: true });
});

superAdminRouter.post('/users/:id/reset-link', (req, res) => {
  const user = db.prepare(`SELECT id, plant_id, email, name FROM users WHERE id = ? AND role != 'super_admin'`).get(req.params.id) as {
    id: string; plant_id: string | null; email: string; name: string;
  } | undefined;
  if (!user) {
    res.status(404).json({ error: 'Account not found' });
    return;
  }
  const created = createPasswordResetToken(user.id, req.user!.id);
  logAudit({ plantId: user.plant_id, actor: req.user!, action: 'user.password_reset_issued', entityType: 'user', entityId: user.id, ip: req.ip });
  res.json({ ...created, email: user.email, name: user.name });
});

// Subscriptions management
superAdminRouter.get('/subscriptions', (req, res) => {
  const status = String(req.query.status || '').trim();
  let sql = `
    SELECT s.*, p.name as plant_name, p.city as plant_city, p.owner_name, p.status as plant_status,
           pl.name as plan_name, pl.code as plan_code, pl.monthly_price, pl.yearly_price
    FROM subscriptions s
    JOIN plants p ON p.id = s.plant_id
    JOIN plans pl ON pl.id = s.plan_id
    WHERE 1=1
  `;
  const params: string[] = [];
  if (status) {
    sql += ` AND s.status = ?`;
    params.push(status);
  }
  sql += ` ORDER BY s.end_date ASC`;
  res.json(db.prepare(sql).all(...params));
});

superAdminRouter.get('/subscription-history', (_req, res) => {
  const rows = db.prepare(`
    SELECT sh.*, p.name as plant_name
    FROM subscription_history sh
    JOIN plants p ON p.id = sh.plant_id
    ORDER BY sh.created_at DESC
    LIMIT 150
  `).all();
  res.json(rows);
});

superAdminRouter.post('/subscriptions/:plantId/modify', (req, res) => {
  const parsed = z.object({
    action: z.enum(['change_plan', 'extend', 'reduce', 'pause', 'resume', 'activate', 'suspend', 'apply_discount']),
    plan_id: z.string().optional(),
    billing_cycle: z.enum(['monthly', 'yearly']).optional(),
    days: z.number().int().min(1).max(1095).optional(),
    discount_type: z.enum(['none', 'percentage', 'fixed']).optional(),
    discount_value: z.number().min(0).optional(),
    grace_days: z.number().int().min(0).max(60).optional(),
    notes: z.string().max(400).optional().default(''),
  }).safeParse(req.body);

  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid modification' });
    return;
  }
  const d = parsed.data;
  const sub = db.prepare(`
    SELECT s.*, pl.name as plan_name, pl.monthly_price, pl.yearly_price
    FROM subscriptions s JOIN plans pl ON pl.id = s.plan_id WHERE s.plant_id = ?
  `).get(req.params.plantId) as Record<string, unknown> | undefined;
  if (!sub) {
    res.status(404).json({ error: 'Subscription not found' });
    return;
  }

  const now = new Date().toISOString();
  withTransaction(() => {
    let newPlanId = String(sub.plan_id);
    let newPlanName = String(sub.plan_name);
    let newCycle = String(sub.billing_cycle) as 'monthly' | 'yearly';
    let newStatus = String(sub.status);
    let newEndDate = String(sub.end_date);
    let discountType = String(sub.discount_type || 'none') as 'none' | 'percentage' | 'fixed';
    let discountValue = Number(sub.discount_value || 0);
    let monthlyPrice = Number(sub.monthly_price);
    let yearlyPrice = Number(sub.yearly_price);
    let graceDays = d.grace_days ?? Number(sub.grace_days || 3);

    if (d.action === 'change_plan' && d.plan_id) {
      const targetPlan = db.prepare('SELECT * FROM plans WHERE id = ?').get(d.plan_id) as {
        id: string; name: string; monthly_price: number; yearly_price: number;
      } | undefined;
      if (!targetPlan) throw new Error('Target plan not found');
      newPlanId = targetPlan.id;
      newPlanName = targetPlan.name;
      monthlyPrice = targetPlan.monthly_price;
      yearlyPrice = targetPlan.yearly_price;
      if (d.billing_cycle) newCycle = d.billing_cycle;
      if (d.discount_type) discountType = d.discount_type;
      if (d.discount_value !== undefined) discountValue = d.discount_value;
    } else if (d.action === 'extend') {
      const base = newEndDate >= todayISO() ? newEndDate : todayISO();
      newEndDate = addDaysISO(base, d.days || 30);
      if (newStatus === 'expired') newStatus = 'active';
    } else if (d.action === 'reduce') {
      newEndDate = addDaysISO(newEndDate, -(d.days || 7));
    } else if (d.action === 'pause') {
      newStatus = 'paused';
      db.prepare('UPDATE plants SET status = ?, updated_at = ? WHERE id = ?').run('paused', now, req.params.plantId);
    } else if (d.action === 'resume' || d.action === 'activate') {
      newStatus = newEndDate >= todayISO() ? 'active' : 'expired';
      if (d.action === 'activate' && newEndDate < todayISO()) {
        newEndDate = addDaysISO(todayISO(), d.days || 30);
        newStatus = 'active';
      }
      db.prepare('UPDATE plants SET status = ?, updated_at = ? WHERE id = ?').run('active', now, req.params.plantId);
    } else if (d.action === 'suspend') {
      newStatus = 'suspended';
      db.prepare('UPDATE plants SET status = ?, updated_at = ? WHERE id = ?').run('suspended', now, req.params.plantId);
    } else if (d.action === 'apply_discount') {
      discountType = d.discount_type || 'none';
      discountValue = d.discount_value ?? 0;
    }

    const origPrice = newCycle === 'yearly' ? yearlyPrice : monthlyPrice;
    const discAmount = discountType === 'percentage'
      ? Math.min(origPrice, Math.round((origPrice * Math.min(100, discountValue)) / 100))
      : discountType === 'fixed'
      ? Math.min(origPrice, Math.round(discountValue))
      : 0;
    const finalAmount = Math.max(0, origPrice - discAmount);

    db.prepare(`
      UPDATE subscriptions SET
        plan_id = ?, billing_cycle = ?, status = ?, end_date = ?, next_renewal_date = ?,
        grace_days = ?, original_price = ?, discount_type = ?, discount_value = ?,
        discount_amount = ?, final_amount = ?, updated_at = ?
      WHERE id = ?
    `).run(
      newPlanId, newCycle, newStatus, newEndDate, newEndDate, graceDays,
      origPrice, discountType, discountValue, discAmount, finalAmount, now, String(sub.id)
    );

    db.prepare(`
      INSERT INTO subscription_history (id, plant_id, subscription_id, action, previous_plan, new_plan, previous_end_date, new_end_date, previous_status, new_status, amount, discount_amount, notes, actor_id, actor_name, created_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `).run(
      newId('sh'), req.params.plantId, String(sub.id), d.action,
      String(sub.plan_name), newPlanName, String(sub.end_date), newEndDate,
      String(sub.status), newStatus, finalAmount, discAmount, d.notes, req.user!.id, req.user!.name, now
    );

    createNotification({
      plantId: req.params.plantId,
      title: 'Subscription Updated',
      message: `Your subscription was updated (${d.action.replace('_', ' ')}). Status: ${newStatus}, Expiry: ${newEndDate}.`,
      type: newStatus === 'suspended' ? 'alert' : 'info',
    });
  });

  logAudit({ plantId: req.params.plantId, actor: req.user!, action: `subscription.${d.action}`, entityType: 'subscription', entityId: String(sub.id), details: d, ip: req.ip });
  res.json({ ok: true });
});

// Billing & Payments
superAdminRouter.get('/payments', (_req, res) => {
  const rows = db.prepare(`
    SELECT sp.*, p.name as plant_name, p.city as plant_city, pl.name as plan_name
    FROM subscription_payments sp
    JOIN plants p ON p.id = sp.plant_id
    JOIN subscriptions s ON s.id = sp.subscription_id
    JOIN plans pl ON pl.id = s.plan_id
    ORDER BY sp.payment_date DESC, sp.created_at DESC
  `).all();
  res.json(rows);
});

superAdminRouter.post('/payments', (req, res) => {
  const parsed = z.object({
    plant_id: z.string().min(1),
    amount: z.number().positive(),
    payment_method: z.string().min(2),
    reference_no: z.string().max(100).optional().default(''),
    status: z.enum(['paid', 'pending', 'refunded']).default('paid'),
    payment_date: z.string().optional(),
    extend_days: z.number().int().min(0).max(366).optional().default(0),
    notes: z.string().max(400).optional().default(''),
  }).safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid payment' });
    return;
  }
  const d = parsed.data;
  const sub = db.prepare('SELECT * FROM subscriptions WHERE plant_id = ?').get(d.plant_id) as {
    id: string; start_date: string; end_date: string; status: string;
  } | undefined;
  if (!sub) {
    res.status(404).json({ error: 'Plant subscription not found' });
    return;
  }
  const payDate = d.payment_date && /^\d{4}-\d{2}-\d{2}$/.test(d.payment_date) ? d.payment_date : todayISO();
  const now = new Date().toISOString();

  withTransaction(() => {
    const newEnd = d.extend_days > 0
      ? addDaysISO(sub.end_date >= todayISO() ? sub.end_date : todayISO(), d.extend_days)
      : sub.end_date;

    db.prepare(`
      INSERT INTO subscription_payments (id, plant_id, subscription_id, amount, payment_method, reference_no, status, period_start, period_end, notes, payment_date, created_by, created_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `).run(newId('sp'), d.plant_id, sub.id, d.amount, d.payment_method, d.reference_no, d.status, sub.end_date, newEnd, d.notes, payDate, req.user!.id, now);

    if (d.status === 'paid' && d.extend_days > 0) {
      db.prepare(`
        UPDATE subscriptions SET status = 'active', end_date = ?, next_renewal_date = ?, updated_at = ? WHERE id = ?
      `).run(newEnd, newEnd, now, sub.id);
      db.prepare(`UPDATE plants SET status = 'active', updated_at = ? WHERE id = ?`).run(now, d.plant_id);
      db.prepare(`
        INSERT INTO subscription_history (id, plant_id, subscription_id, action, previous_end_date, new_end_date, previous_status, new_status, amount, notes, actor_id, actor_name, created_at)
        VALUES (?, ?, ?, 'renewed', ?, ?, ?, 'active', ?, ?, ?, ?, ?)
      `).run(newId('sh'), d.plant_id, sub.id, sub.end_date, newEnd, sub.status, d.amount, `Payment recorded (${d.reference_no || d.payment_method})`, req.user!.id, req.user!.name, now);
    }

    createNotification({
      plantId: d.plant_id,
      title: 'Subscription Payment Recorded',
      message: `PKR ${d.amount.toLocaleString()} payment (${d.status}) recorded via ${d.payment_method}.`,
      type: 'success',
    });
  });

  logAudit({ plantId: d.plant_id, actor: req.user!, action: 'billing.payment_recorded', entityType: 'subscription_payment', details: d, ip: req.ip });
  res.status(201).json({ ok: true });
});

// Discounts CRUD
superAdminRouter.get('/discounts', (_req, res) => {
  res.json(db.prepare(`
    SELECT d.*, pl.name as plan_name, p.name as plant_name
    FROM discounts d
    LEFT JOIN plans pl ON pl.id = d.plan_id
    LEFT JOIN plants p ON p.id = d.plant_id
    ORDER BY d.created_at DESC
  `).all());
});

superAdminRouter.post('/discounts', (req, res) => {
  const parsed = z.object({
    code: z.string().trim().min(2).max(32),
    title: z.string().trim().min(2).max(100),
    type: z.enum(['percentage', 'fixed']),
    value: z.number().positive(),
    plan_id: z.string().nullable().optional(),
    plant_id: z.string().nullable().optional(),
    valid_until: z.string().nullable().optional(),
  }).safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid discount' });
    return;
  }
  const d = parsed.data;
  const code = d.code.toUpperCase().replace(/[^A-Z0-9_-]/g, '');
  try {
    const id = newId('dsc');
    db.prepare(`
      INSERT INTO discounts (id, code, title, type, value, plan_id, plant_id, valid_until, is_active, created_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, 1, ?)
    `).run(id, code, d.title, d.type, d.value, d.plan_id || null, d.plant_id || null, d.valid_until || null, new Date().toISOString());
    logAudit({ plantId: d.plant_id || null, actor: req.user!, action: 'discount.created', entityType: 'discount', entityId: id, details: { code, type: d.type, value: d.value }, ip: req.ip });
    res.status(201).json({ id });
  } catch {
    res.status(409).json({ error: 'Discount code already exists.' });
  }
});

superAdminRouter.patch('/discounts/:id/toggle', (req, res) => {
  const row = db.prepare('SELECT id, is_active FROM discounts WHERE id = ?').get(req.params.id) as { id: string; is_active: number } | undefined;
  if (!row) {
    res.status(404).json({ error: 'Discount not found' });
    return;
  }
  const next = row.is_active === 1 ? 0 : 1;
  db.prepare('UPDATE discounts SET is_active = ? WHERE id = ?').run(next, row.id);
  res.json({ ok: true, is_active: next });
});

// Revenue Reports
superAdminRouter.get('/reports/revenue', (req, res) => {
  const { start, end } = resolveDateRange(String(req.query.range || 'this_month'), String(req.query.from || ''), String(req.query.to || ''));
  const rows = db.prepare(`
    SELECT sp.id, sp.payment_date, sp.amount, sp.payment_method, sp.reference_no, sp.status,
           p.name as plant_name, p.city, pl.name as plan_name
    FROM subscription_payments sp
    JOIN plants p ON p.id = sp.plant_id
    JOIN subscriptions s ON s.id = sp.subscription_id
    JOIN plans pl ON pl.id = s.plan_id
    WHERE sp.payment_date BETWEEN ? AND ?
    ORDER BY sp.payment_date DESC
  `).all(start, end);

  const summary = db.prepare(`
    SELECT
      COALESCE(SUM(CASE WHEN status = 'paid' THEN amount ELSE 0 END), 0) as paid_total,
      COALESCE(SUM(CASE WHEN status = 'pending' THEN amount ELSE 0 END), 0) as pending_total,
      COALESCE(SUM(CASE WHEN status = 'refunded' THEN amount ELSE 0 END), 0) as refunded_total,
      COUNT(*) as transactions
    FROM subscription_payments
    WHERE payment_date BETWEEN ? AND ?
  `).get(start, end);

  res.json({ range: { start, end }, summary, rows });
});

// Notifications
superAdminRouter.get('/notifications', (_req, res) => {
  res.json(db.prepare(`SELECT * FROM notifications WHERE plant_id IS NULL ORDER BY created_at DESC LIMIT 100`).all());
});

superAdminRouter.post('/notifications/:id/read', (req, res) => {
  db.prepare('UPDATE notifications SET is_read = 1 WHERE id = ? AND plant_id IS NULL').run(req.params.id);
  res.json({ ok: true });
});

superAdminRouter.post('/notifications/read-all', (_req, res) => {
  db.prepare('UPDATE notifications SET is_read = 1 WHERE plant_id IS NULL').run();
  res.json({ ok: true });
});

// Audit Logs
superAdminRouter.get('/audit-logs', (req, res) => {
  const limit = Math.min(300, Math.max(20, Number(req.query.limit || 120)));
  const rows = db.prepare(`
    SELECT a.*, p.name as plant_name
    FROM audit_logs a
    LEFT JOIN plants p ON p.id = a.plant_id
    ORDER BY a.created_at DESC
    LIMIT ?
  `).all(limit);
  res.json(rows);
});

// Platform Settings
superAdminRouter.get('/settings', (_req, res) => {
  const settings = db.prepare('SELECT * FROM platform_settings WHERE id = 1').get();
  res.json({ settings, integrations: getIntegrationStatus() });
});

superAdminRouter.put('/settings', (req, res) => {
  const parsed = z.object({
    platform_name: z.string().trim().min(2).max(100),
    support_email: z.string().trim().email(),
    support_phone: z.string().trim().max(30).optional().default(''),
    default_trial_days: z.number().int().min(1).max(60),
    default_grace_days: z.number().int().min(0).max(30),
    default_yearly_discount_pct: z.number().min(0).max(80),
    payment_instructions: z.string().max(600).optional().default(''),
  }).safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid settings' });
    return;
  }
  const d = parsed.data;
  db.prepare(`
    UPDATE platform_settings SET
      platform_name = ?, support_email = ?, support_phone = ?, default_trial_days = ?,
      default_grace_days = ?, default_yearly_discount_pct = ?, payment_instructions = ?, updated_at = ?
    WHERE id = 1
  `).run(d.platform_name, d.support_email, d.support_phone, d.default_trial_days, d.default_grace_days, d.default_yearly_discount_pct, d.payment_instructions, new Date().toISOString());
  logAudit({ plantId: null, actor: req.user!, action: 'platform.settings_updated', entityType: 'settings', entityId: '1', details: d, ip: req.ip });
  res.json({ settings: db.prepare('SELECT * FROM platform_settings WHERE id = 1').get(), integrations: getIntegrationStatus() });
});

import { DatabaseSync } from 'node:sqlite';
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';

const dbPath = path.resolve(process.env.SQLITE_DB_PATH || './data/aquaflow.db');
const dbDir = path.dirname(dbPath);
if (!fs.existsSync(dbDir)) {
  fs.mkdirSync(dbDir, { recursive: true });
}

export const db = new DatabaseSync(dbPath);

db.exec('PRAGMA journal_mode = WAL;');
db.exec('PRAGMA foreign_keys = ON;');
db.exec('PRAGMA busy_timeout = 5000;');

export function newId(prefix = 'id'): string {
  return `${prefix}_${crypto.randomUUID().replace(/-/g, '').slice(0, 16)}`;
}

export function withTransaction<T>(fn: () => T): T {
  db.exec('BEGIN IMMEDIATE;');
  try {
    const result = fn();
    db.exec('COMMIT;');
    return result;
  } catch (err) {
    try {
      db.exec('ROLLBACK;');
    } catch {
      // ignore rollback error if already aborted
    }
    throw err;
  }
}

export function initSchema(): void {
  db.exec(`
    CREATE TABLE IF NOT EXISTS platform_settings (
      id INTEGER PRIMARY KEY CHECK (id = 1),
      platform_name TEXT NOT NULL DEFAULT 'AquaFlow SaaS',
      support_email TEXT NOT NULL DEFAULT 'support@aquaflow.local',
      support_phone TEXT NOT NULL DEFAULT '',
      currency TEXT NOT NULL DEFAULT 'PKR',
      default_trial_days INTEGER NOT NULL DEFAULT 7,
      default_grace_days INTEGER NOT NULL DEFAULT 3,
      default_yearly_discount_pct REAL NOT NULL DEFAULT 15,
      payment_instructions TEXT NOT NULL DEFAULT 'Bank transfer, JazzCash, or Easypaisa supported. Share receipt reference with platform admin for activation.',
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS plans (
      id TEXT PRIMARY KEY,
      code TEXT UNIQUE NOT NULL,
      name TEXT NOT NULL,
      description TEXT NOT NULL DEFAULT '',
      monthly_price REAL NOT NULL,
      yearly_price REAL NOT NULL,
      yearly_discount_pct REAL NOT NULL DEFAULT 0,
      trial_days INTEGER NOT NULL DEFAULT 7,
      max_customers INTEGER NOT NULL DEFAULT 500,
      max_riders INTEGER NOT NULL DEFAULT 10,
      max_staff INTEGER NOT NULL DEFAULT 10,
      features_json TEXT NOT NULL DEFAULT '[]',
      is_active INTEGER NOT NULL DEFAULT 1,
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS plants (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      owner_name TEXT NOT NULL,
      admin_email TEXT NOT NULL,
      phone TEXT NOT NULL,
      address TEXT NOT NULL DEFAULT '',
      city TEXT NOT NULL DEFAULT '',
      logo_url TEXT NOT NULL DEFAULT '',
      status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'suspended', 'paused')),
      water_price REAL NOT NULL DEFAULT 50,
      bottle_price REAL NOT NULL DEFAULT 1000,
      delivery_charge REAL NOT NULL DEFAULT 0,
      invoice_prefix TEXT NOT NULL DEFAULT 'INV',
      invoice_footer TEXT NOT NULL DEFAULT 'Thank you for choosing pure drinking water.',
      low_stock_threshold INTEGER NOT NULL DEFAULT 20,
      filter_reminder_days INTEGER NOT NULL DEFAULT 90,
      last_filter_replaced_at TEXT,
      whatsapp_enabled INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS users (
      id TEXT PRIMARY KEY,
      plant_id TEXT REFERENCES plants(id) ON DELETE RESTRICT,
      name TEXT NOT NULL,
      email TEXT UNIQUE NOT NULL,
      phone TEXT NOT NULL DEFAULT '',
      password_hash TEXT NOT NULL,
      role TEXT NOT NULL CHECK (role IN ('super_admin', 'plant_admin', 'manager', 'accountant', 'rider', 'staff')),
      permissions_json TEXT NOT NULL DEFAULT '[]',
      is_active INTEGER NOT NULL DEFAULT 1,
      last_login_at TEXT,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );
    CREATE INDEX IF NOT EXISTS idx_users_plant ON users(plant_id);
    CREATE INDEX IF NOT EXISTS idx_users_role ON users(role);

    CREATE TABLE IF NOT EXISTS sessions (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      refresh_token_hash TEXT UNIQUE NOT NULL,
      remember_me INTEGER NOT NULL DEFAULT 0,
      user_agent TEXT NOT NULL DEFAULT '',
      expires_at TEXT NOT NULL,
      revoked_at TEXT,
      created_at TEXT NOT NULL
    );
    CREATE INDEX IF NOT EXISTS idx_sessions_user ON sessions(user_id);

    CREATE TABLE IF NOT EXISTS password_resets (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      token_hash TEXT UNIQUE NOT NULL,
      expires_at TEXT NOT NULL,
      used_at TEXT,
      created_by TEXT,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS discounts (
      id TEXT PRIMARY KEY,
      code TEXT UNIQUE NOT NULL,
      title TEXT NOT NULL,
      type TEXT NOT NULL CHECK (type IN ('percentage', 'fixed')),
      value REAL NOT NULL,
      plan_id TEXT REFERENCES plans(id) ON DELETE SET NULL,
      plant_id TEXT REFERENCES plants(id) ON DELETE SET NULL,
      valid_until TEXT,
      is_active INTEGER NOT NULL DEFAULT 1,
      usage_count INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS subscriptions (
      id TEXT PRIMARY KEY,
      plant_id TEXT UNIQUE NOT NULL REFERENCES plants(id) ON DELETE RESTRICT,
      plan_id TEXT NOT NULL REFERENCES plans(id),
      billing_cycle TEXT NOT NULL CHECK (billing_cycle IN ('monthly', 'yearly')),
      status TEXT NOT NULL CHECK (status IN ('trial', 'active', 'paused', 'expired', 'suspended')),
      start_date TEXT NOT NULL,
      end_date TEXT NOT NULL,
      next_renewal_date TEXT NOT NULL,
      grace_days INTEGER NOT NULL DEFAULT 3,
      original_price REAL NOT NULL,
      discount_type TEXT CHECK (discount_type IN ('percentage', 'fixed', 'none')) DEFAULT 'none',
      discount_value REAL NOT NULL DEFAULT 0,
      discount_amount REAL NOT NULL DEFAULT 0,
      final_amount REAL NOT NULL,
      notes TEXT NOT NULL DEFAULT '',
      paused_at TEXT,
      updated_at TEXT NOT NULL,
      created_at TEXT NOT NULL
    );
    CREATE INDEX IF NOT EXISTS idx_subscriptions_status ON subscriptions(status);
    CREATE INDEX IF NOT EXISTS idx_subscriptions_end ON subscriptions(end_date);

    CREATE TABLE IF NOT EXISTS subscription_history (
      id TEXT PRIMARY KEY,
      plant_id TEXT NOT NULL REFERENCES plants(id) ON DELETE RESTRICT,
      subscription_id TEXT NOT NULL REFERENCES subscriptions(id) ON DELETE CASCADE,
      action TEXT NOT NULL,
      previous_plan TEXT,
      new_plan TEXT,
      previous_end_date TEXT,
      new_end_date TEXT,
      previous_status TEXT,
      new_status TEXT,
      amount REAL NOT NULL DEFAULT 0,
      discount_amount REAL NOT NULL DEFAULT 0,
      notes TEXT NOT NULL DEFAULT '',
      actor_id TEXT,
      actor_name TEXT NOT NULL DEFAULT '',
      created_at TEXT NOT NULL
    );
    CREATE INDEX IF NOT EXISTS idx_sub_hist_plant ON subscription_history(plant_id);

    CREATE TABLE IF NOT EXISTS subscription_payments (
      id TEXT PRIMARY KEY,
      plant_id TEXT NOT NULL REFERENCES plants(id) ON DELETE RESTRICT,
      subscription_id TEXT NOT NULL REFERENCES subscriptions(id),
      amount REAL NOT NULL,
      payment_method TEXT NOT NULL,
      reference_no TEXT NOT NULL DEFAULT '',
      status TEXT NOT NULL CHECK (status IN ('paid', 'pending', 'refunded')) DEFAULT 'paid',
      period_start TEXT NOT NULL,
      period_end TEXT NOT NULL,
      notes TEXT NOT NULL DEFAULT '',
      payment_date TEXT NOT NULL,
      created_by TEXT,
      created_at TEXT NOT NULL
    );
    CREATE INDEX IF NOT EXISTS idx_sub_pay_plant ON subscription_payments(plant_id);
    CREATE INDEX IF NOT EXISTS idx_sub_pay_date ON subscription_payments(payment_date);

    CREATE TABLE IF NOT EXISTS riders (
      id TEXT PRIMARY KEY,
      plant_id TEXT NOT NULL REFERENCES plants(id) ON DELETE RESTRICT,
      user_id TEXT UNIQUE REFERENCES users(id) ON DELETE SET NULL,
      name TEXT NOT NULL,
      phone TEXT NOT NULL,
      address TEXT NOT NULL DEFAULT '',
      cnic TEXT NOT NULL DEFAULT '',
      joining_date TEXT NOT NULL,
      salary REAL NOT NULL DEFAULT 0,
      area TEXT NOT NULL DEFAULT '',
      profile_picture TEXT NOT NULL DEFAULT '',
      status TEXT NOT NULL CHECK (status IN ('active', 'inactive')) DEFAULT 'active',
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );
    CREATE INDEX IF NOT EXISTS idx_riders_plant ON riders(plant_id);

    CREATE TABLE IF NOT EXISTS customers (
      id TEXT PRIMARY KEY,
      plant_id TEXT NOT NULL REFERENCES plants(id) ON DELETE RESTRICT,
      name TEXT NOT NULL,
      phone TEXT NOT NULL,
      secondary_phone TEXT NOT NULL DEFAULT '',
      address TEXT NOT NULL DEFAULT '',
      lat REAL,
      lng REAL,
      customer_type TEXT NOT NULL CHECK (customer_type IN ('home', 'office', 'walk_in', 'refill')) DEFAULT 'home',
      delivery_preference TEXT NOT NULL DEFAULT 'on_demand',
      assigned_rider_id TEXT REFERENCES riders(id) ON DELETE SET NULL,
      owned_bottles INTEGER NOT NULL DEFAULT 0,
      outstanding_balance REAL NOT NULL DEFAULT 0,
      total_water_purchased INTEGER NOT NULL DEFAULT 0,
      total_bottles_purchased INTEGER NOT NULL DEFAULT 0,
      total_payments REAL NOT NULL DEFAULT 0,
      notes TEXT NOT NULL DEFAULT '',
      status TEXT NOT NULL CHECK (status IN ('active', 'inactive')) DEFAULT 'active',
      registration_date TEXT NOT NULL,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );
    CREATE INDEX IF NOT EXISTS idx_customers_plant ON customers(plant_id);
    CREATE INDEX IF NOT EXISTS idx_customers_phone ON customers(plant_id, phone);
    CREATE INDEX IF NOT EXISTS idx_customers_rider ON customers(assigned_rider_id);

    CREATE TABLE IF NOT EXISTS employees (
      id TEXT PRIMARY KEY,
      plant_id TEXT NOT NULL REFERENCES plants(id) ON DELETE RESTRICT,
      user_id TEXT UNIQUE REFERENCES users(id) ON DELETE SET NULL,
      name TEXT NOT NULL,
      role TEXT NOT NULL,
      phone TEXT NOT NULL DEFAULT '',
      salary REAL NOT NULL DEFAULT 0,
      advance_balance REAL NOT NULL DEFAULT 0,
      joining_date TEXT NOT NULL,
      status TEXT NOT NULL CHECK (status IN ('active', 'inactive')) DEFAULT 'active',
      notes TEXT NOT NULL DEFAULT '',
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );
    CREATE INDEX IF NOT EXISTS idx_employees_plant ON employees(plant_id);

    CREATE TABLE IF NOT EXISTS attendance (
      id TEXT PRIMARY KEY,
      plant_id TEXT NOT NULL REFERENCES plants(id) ON DELETE RESTRICT,
      employee_id TEXT NOT NULL REFERENCES employees(id) ON DELETE CASCADE,
      attendance_date TEXT NOT NULL,
      status TEXT NOT NULL CHECK (status IN ('present', 'absent', 'leave', 'half_day')),
      notes TEXT NOT NULL DEFAULT '',
      created_at TEXT NOT NULL,
      UNIQUE(plant_id, employee_id, attendance_date)
    );

    CREATE TABLE IF NOT EXISTS salary_payments (
      id TEXT PRIMARY KEY,
      plant_id TEXT NOT NULL REFERENCES plants(id) ON DELETE RESTRICT,
      employee_id TEXT REFERENCES employees(id) ON DELETE SET NULL,
      rider_id TEXT REFERENCES riders(id) ON DELETE SET NULL,
      recipient_name TEXT NOT NULL,
      payment_type TEXT NOT NULL CHECK (payment_type IN ('salary', 'advance')),
      amount REAL NOT NULL,
      month_key TEXT NOT NULL,
      payment_method TEXT NOT NULL,
      payment_date TEXT NOT NULL,
      notes TEXT NOT NULL DEFAULT '',
      created_by TEXT,
      created_at TEXT NOT NULL
    );
    CREATE INDEX IF NOT EXISTS idx_salary_plant ON salary_payments(plant_id);

    CREATE TABLE IF NOT EXISTS inventory (
      plant_id TEXT PRIMARY KEY REFERENCES plants(id) ON DELETE RESTRICT,
      opening_stock INTEGER NOT NULL DEFAULT 0,
      new_bottle_stock INTEGER NOT NULL DEFAULT 0,
      sold_bottles INTEGER NOT NULL DEFAULT 0,
      filled_bottles INTEGER NOT NULL DEFAULT 0,
      empty_plant_bottles INTEGER NOT NULL DEFAULT 0,
      damaged_bottles INTEGER NOT NULL DEFAULT 0,
      missing_bottles INTEGER NOT NULL DEFAULT 0,
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS bottle_transactions (
      id TEXT PRIMARY KEY,
      plant_id TEXT NOT NULL REFERENCES plants(id) ON DELETE RESTRICT,
      tx_type TEXT NOT NULL CHECK (tx_type IN ('opening', 'purchase_new', 'sale_new', 'fill_batch', 'issue_rider', 'return_empty_rider', 'delivery_out', 'delivery_return_empty', 'damaged', 'missing', 'adjustment')),
      quantity INTEGER NOT NULL,
      direction TEXT NOT NULL CHECK (direction IN ('in', 'out', 'transfer')),
      customer_id TEXT REFERENCES customers(id) ON DELETE SET NULL,
      rider_id TEXT REFERENCES riders(id) ON DELETE SET NULL,
      sale_id TEXT,
      delivery_id TEXT,
      notes TEXT NOT NULL DEFAULT '',
      created_by TEXT,
      tx_date TEXT NOT NULL,
      created_at TEXT NOT NULL
    );
    CREATE INDEX IF NOT EXISTS idx_bottle_tx_plant ON bottle_transactions(plant_id, tx_date);

    CREATE TABLE IF NOT EXISTS sales (
      id TEXT PRIMARY KEY,
      plant_id TEXT NOT NULL REFERENCES plants(id) ON DELETE RESTRICT,
      invoice_no TEXT NOT NULL,
      customer_id TEXT REFERENCES customers(id) ON DELETE SET NULL,
      customer_name TEXT NOT NULL,
      channel TEXT NOT NULL CHECK (channel IN ('pos', 'delivery')) DEFAULT 'pos',
      water_qty INTEGER NOT NULL DEFAULT 0,
      water_unit_price REAL NOT NULL DEFAULT 0,
      water_amount REAL NOT NULL DEFAULT 0,
      bottle_qty INTEGER NOT NULL DEFAULT 0,
      bottle_unit_price REAL NOT NULL DEFAULT 0,
      bottle_amount REAL NOT NULL DEFAULT 0,
      delivery_charge REAL NOT NULL DEFAULT 0,
      discount_amount REAL NOT NULL DEFAULT 0,
      total_amount REAL NOT NULL,
      paid_amount REAL NOT NULL,
      due_amount REAL NOT NULL,
      payment_method TEXT NOT NULL,
      payment_status TEXT NOT NULL CHECK (payment_status IN ('paid', 'partial', 'credit')),
      notes TEXT NOT NULL DEFAULT '',
      created_by TEXT,
      sale_date TEXT NOT NULL,
      created_at TEXT NOT NULL,
      UNIQUE(plant_id, invoice_no)
    );
    CREATE INDEX IF NOT EXISTS idx_sales_plant_date ON sales(plant_id, sale_date);
    CREATE INDEX IF NOT EXISTS idx_sales_customer ON sales(customer_id);

    CREATE TABLE IF NOT EXISTS sale_items (
      id TEXT PRIMARY KEY,
      plant_id TEXT NOT NULL REFERENCES plants(id) ON DELETE RESTRICT,
      sale_id TEXT NOT NULL REFERENCES sales(id) ON DELETE CASCADE,
      item_type TEXT NOT NULL CHECK (item_type IN ('water_refill', 'new_bottle', 'delivery_fee')),
      description TEXT NOT NULL,
      qty INTEGER NOT NULL,
      unit_price REAL NOT NULL,
      line_total REAL NOT NULL
    );
    CREATE INDEX IF NOT EXISTS idx_sale_items_sale ON sale_items(sale_id);

    CREATE TABLE IF NOT EXISTS deliveries (
      id TEXT PRIMARY KEY,
      plant_id TEXT NOT NULL REFERENCES plants(id) ON DELETE RESTRICT,
      order_no TEXT NOT NULL,
      customer_id TEXT NOT NULL REFERENCES customers(id) ON DELETE RESTRICT,
      rider_id TEXT REFERENCES riders(id) ON DELETE SET NULL,
      schedule_type TEXT NOT NULL CHECK (schedule_type IN ('one_time', 'daily', 'weekly', 'custom')) DEFAULT 'one_time',
      scheduled_date TEXT NOT NULL,
      requested_water_qty INTEGER NOT NULL DEFAULT 0,
      requested_bottle_qty INTEGER NOT NULL DEFAULT 0,
      delivered_water_qty INTEGER NOT NULL DEFAULT 0,
      delivered_bottle_qty INTEGER NOT NULL DEFAULT 0,
      returned_empty_qty INTEGER NOT NULL DEFAULT 0,
      undelivered_qty INTEGER NOT NULL DEFAULT 0,
      water_amount REAL NOT NULL DEFAULT 0,
      bottle_amount REAL NOT NULL DEFAULT 0,
      delivery_charge REAL NOT NULL DEFAULT 0,
      total_amount REAL NOT NULL DEFAULT 0,
      collected_amount REAL NOT NULL DEFAULT 0,
      payment_method TEXT NOT NULL DEFAULT 'cash',
      status TEXT NOT NULL CHECK (status IN ('pending', 'assigned', 'out_for_delivery', 'delivered', 'partially_delivered', 'failed', 'cancelled')) DEFAULT 'pending',
      notes TEXT NOT NULL DEFAULT '',
      sale_id TEXT REFERENCES sales(id) ON DELETE SET NULL,
      created_by TEXT,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL,
      UNIQUE(plant_id, order_no)
    );
    CREATE INDEX IF NOT EXISTS idx_deliveries_plant_date ON deliveries(plant_id, scheduled_date);
    CREATE INDEX IF NOT EXISTS idx_deliveries_rider ON deliveries(rider_id, status);

    CREATE TABLE IF NOT EXISTS rider_reconciliations (
      id TEXT PRIMARY KEY,
      plant_id TEXT NOT NULL REFERENCES plants(id) ON DELETE RESTRICT,
      rider_id TEXT NOT NULL REFERENCES riders(id) ON DELETE RESTRICT,
      recon_date TEXT NOT NULL,
      issued_filled INTEGER NOT NULL DEFAULT 0,
      delivered_qty INTEGER NOT NULL DEFAULT 0,
      returned_empty INTEGER NOT NULL DEFAULT 0,
      remaining_filled INTEGER NOT NULL DEFAULT 0,
      with_customers INTEGER NOT NULL DEFAULT 0,
      cash_expected REAL NOT NULL DEFAULT 0,
      cash_collected REAL NOT NULL DEFAULT 0,
      cash_outstanding REAL NOT NULL DEFAULT 0,
      notes TEXT NOT NULL DEFAULT '',
      created_by TEXT,
      created_at TEXT NOT NULL
    );
    CREATE INDEX IF NOT EXISTS idx_recon_plant ON rider_reconciliations(plant_id, recon_date);

    CREATE TABLE IF NOT EXISTS expenses (
      id TEXT PRIMARY KEY,
      plant_id TEXT NOT NULL REFERENCES plants(id) ON DELETE RESTRICT,
      category TEXT NOT NULL,
      amount REAL NOT NULL,
      expense_date TEXT NOT NULL,
      payment_method TEXT NOT NULL DEFAULT 'cash',
      reference_no TEXT NOT NULL DEFAULT '',
      receipt_name TEXT NOT NULL DEFAULT '',
      notes TEXT NOT NULL DEFAULT '',
      created_by TEXT,
      is_deleted INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );
    CREATE INDEX IF NOT EXISTS idx_expenses_plant_date ON expenses(plant_id, expense_date);

    CREATE TABLE IF NOT EXISTS suppliers (
      id TEXT PRIMARY KEY,
      plant_id TEXT NOT NULL REFERENCES plants(id) ON DELETE RESTRICT,
      name TEXT NOT NULL,
      phone TEXT NOT NULL DEFAULT '',
      email TEXT NOT NULL DEFAULT '',
      address TEXT NOT NULL DEFAULT '',
      balance REAL NOT NULL DEFAULT 0,
      notes TEXT NOT NULL DEFAULT '',
      status TEXT NOT NULL CHECK (status IN ('active', 'inactive')) DEFAULT 'active',
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );
    CREATE INDEX IF NOT EXISTS idx_suppliers_plant ON suppliers(plant_id);

    CREATE TABLE IF NOT EXISTS purchases (
      id TEXT PRIMARY KEY,
      plant_id TEXT NOT NULL REFERENCES plants(id) ON DELETE RESTRICT,
      supplier_id TEXT NOT NULL REFERENCES suppliers(id) ON DELETE RESTRICT,
      invoice_no TEXT NOT NULL,
      category TEXT NOT NULL,
      quantity INTEGER NOT NULL DEFAULT 0,
      unit_cost REAL NOT NULL DEFAULT 0,
      total_amount REAL NOT NULL,
      paid_amount REAL NOT NULL,
      due_amount REAL NOT NULL,
      purchase_date TEXT NOT NULL,
      notes TEXT NOT NULL DEFAULT '',
      created_by TEXT,
      created_at TEXT NOT NULL
    );
    CREATE INDEX IF NOT EXISTS idx_purchases_plant ON purchases(plant_id, purchase_date);

    CREATE TABLE IF NOT EXISTS payments (
      id TEXT PRIMARY KEY,
      plant_id TEXT NOT NULL REFERENCES plants(id) ON DELETE RESTRICT,
      party_type TEXT NOT NULL CHECK (party_type IN ('customer', 'supplier', 'rider', 'other')),
      party_id TEXT,
      party_name TEXT NOT NULL DEFAULT '',
      sale_id TEXT,
      purchase_id TEXT,
      amount REAL NOT NULL,
      direction TEXT NOT NULL CHECK (direction IN ('in', 'out')),
      method TEXT NOT NULL,
      reference_no TEXT NOT NULL DEFAULT '',
      payment_date TEXT NOT NULL,
      notes TEXT NOT NULL DEFAULT '',
      created_by TEXT,
      created_at TEXT NOT NULL
    );
    CREATE INDEX IF NOT EXISTS idx_payments_plant_date ON payments(plant_id, payment_date);

    CREATE TABLE IF NOT EXISTS ledger_entries (
      id TEXT PRIMARY KEY,
      plant_id TEXT NOT NULL REFERENCES plants(id) ON DELETE RESTRICT,
      entry_date TEXT NOT NULL,
      account TEXT NOT NULL,
      debit REAL NOT NULL DEFAULT 0,
      credit REAL NOT NULL DEFAULT 0,
      description TEXT NOT NULL,
      ref_type TEXT NOT NULL,
      ref_id TEXT NOT NULL,
      created_at TEXT NOT NULL
    );
    CREATE INDEX IF NOT EXISTS idx_ledger_plant_date ON ledger_entries(plant_id, entry_date);
    CREATE INDEX IF NOT EXISTS idx_ledger_account ON ledger_entries(plant_id, account);

    CREATE TABLE IF NOT EXISTS daily_closings (
      id TEXT PRIMARY KEY,
      plant_id TEXT NOT NULL REFERENCES plants(id) ON DELETE RESTRICT,
      closing_date TEXT NOT NULL,
      opening_cash REAL NOT NULL DEFAULT 0,
      cash_sales REAL NOT NULL DEFAULT 0,
      cash_collections REAL NOT NULL DEFAULT 0,
      cash_expenses REAL NOT NULL DEFAULT 0,
      cash_salaries REAL NOT NULL DEFAULT 0,
      expected_cash REAL NOT NULL DEFAULT 0,
      actual_cash REAL NOT NULL DEFAULT 0,
      variance REAL NOT NULL DEFAULT 0,
      notes TEXT NOT NULL DEFAULT '',
      closed_by TEXT,
      created_at TEXT NOT NULL,
      UNIQUE(plant_id, closing_date)
    );

    CREATE TABLE IF NOT EXISTS notifications (
      id TEXT PRIMARY KEY,
      plant_id TEXT REFERENCES plants(id) ON DELETE CASCADE,
      user_id TEXT REFERENCES users(id) ON DELETE CASCADE,
      title TEXT NOT NULL,
      message TEXT NOT NULL,
      type TEXT NOT NULL DEFAULT 'info',
      channel TEXT NOT NULL DEFAULT 'in_app',
      delivery_status TEXT NOT NULL DEFAULT 'delivered',
      is_read INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL
    );
    CREATE INDEX IF NOT EXISTS idx_notif_plant ON notifications(plant_id, is_read);

    CREATE TABLE IF NOT EXISTS audit_logs (
      id TEXT PRIMARY KEY,
      plant_id TEXT,
      actor_id TEXT,
      actor_name TEXT NOT NULL DEFAULT '',
      actor_role TEXT NOT NULL DEFAULT '',
      action TEXT NOT NULL,
      entity_type TEXT NOT NULL,
      entity_id TEXT,
      details_json TEXT NOT NULL DEFAULT '{}',
      ip_address TEXT NOT NULL DEFAULT '',
      created_at TEXT NOT NULL
    );
    CREATE INDEX IF NOT EXISTS idx_audit_plant ON audit_logs(plant_id, created_at);
  `);

  const now = new Date().toISOString();

  // Seed default platform settings singleton if missing
  const settingsExists = db.prepare('SELECT id FROM platform_settings WHERE id = 1').get();
  if (!settingsExists) {
    db.prepare(`
      INSERT INTO platform_settings (id, updated_at) VALUES (1, ?)
    `).run(now);
  }

  // Seed exact 3 initial subscription plans ONLY when empty
  const planCount = db.prepare('SELECT COUNT(*) as c FROM plans').get() as { c: number };
  if (planCount.c === 0) {
    const insertPlan = db.prepare(`
      INSERT INTO plans (id, code, name, description, monthly_price, yearly_price, yearly_discount_pct, trial_days, max_customers, max_riders, max_staff, features_json, is_active, updated_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1, ?)
    `);
    insertPlan.run(
      'plan_basic',
      'BASIC',
      'Basic',
      'For single-counter local plants starting digital sales and bottle tracking.',
      1000,
      10200,
      15,
      7,
      250,
      3,
      5,
      JSON.stringify(['POS Counter Sales', 'Up to 250 Customers', 'Up to 3 Riders', 'Bottle Inventory Ledger', 'Basic Reports']),
      now
    );
    insertPlan.run(
      'plan_professional',
      'PROFESSIONAL',
      'Professional',
      'For growing delivery plants managing multiple riders, expenses, and accounting.',
      2000,
      20400,
      15,
      7,
      1500,
      15,
      20,
      JSON.stringify(['Everything in Basic', 'Up to 1,500 Customers', 'Up to 15 Riders', 'Delivery Scheduling & Reconciliation', 'Expenses, Payroll & Accounting', 'PDF & Excel Exports']),
      now
    );
    insertPlan.run(
      'plan_enterprise',
      'ENTERPRISE',
      'Enterprise',
      'For high-volume regional filtration plants with unlimited operations and audit control.',
      3000,
      30600,
      15,
      7,
      99999,
      999,
      999,
      JSON.stringify(['Everything in Professional', 'Unlimited Customers & Riders', 'Supplier & Purchase Ledgers', 'Granular Staff Permissions', 'Priority WhatsApp & Map Integration', 'Full Audit History']),
      now
    );
  }
}

export function addColumnIfMissing(table: string, column: string, definition: string): void {
  const cols = db.prepare(`PRAGMA table_info(${table})`).all() as Array<{ name: string }>;
  if (!cols.some((c) => c.name === column)) {
    db.exec(`ALTER TABLE ${table} ADD COLUMN ${column} ${definition};`);
  }
}

function backupDatabaseOnce(): void {
  try {
    if (!fs.existsSync(dbPath)) return;
    const stat = fs.statSync(dbPath);
    if (stat.size === 0) return;
    // Only auto-backup production/persistent DBs (skip ephemeral temp test DBs if marked)
    if (process.env.SKIP_DB_BACKUP === '1') return;
    const backupDir = path.join(dbDir, 'backups');
    if (!fs.existsSync(backupDir)) {
      fs.mkdirSync(backupDir, { recursive: true });
    }
    const stamp = new Date().toISOString().replace(/[:.]/g, '-').slice(0, 19);
    const marker = path.join(backupDir, `.pre-v2-backup-done`);
    if (fs.existsSync(marker)) return;
    const backupFile = path.join(backupDir, `aquaflow-backup-${stamp}.db`);
    db.exec(`VACUUM INTO '${backupFile.replace(/'/g, "''")}';`);
    fs.writeFileSync(marker, `${stamp}\n${backupFile}\n`, 'utf8');
  } catch {
    // Non-fatal: continue startup if backup directory isn't writable
  }
}

function migrateSchemaV2(): void {
  const now = new Date().toISOString();

  // Users: forced first-login password change
  addColumnIfMissing('users', 'must_change_password', 'INTEGER NOT NULL DEFAULT 0');

  // Employees: unified HR + rider directory
  addColumnIfMissing('employees', 'designation', "TEXT NOT NULL DEFAULT 'Other'");
  addColumnIfMissing('employees', 'email', "TEXT NOT NULL DEFAULT ''");
  addColumnIfMissing('employees', 'address', "TEXT NOT NULL DEFAULT ''");
  addColumnIfMissing('employees', 'profile_picture', "TEXT NOT NULL DEFAULT ''");
  addColumnIfMissing('employees', 'area', "TEXT NOT NULL DEFAULT ''");
  addColumnIfMissing('employees', 'cnic', "TEXT NOT NULL DEFAULT ''");
  addColumnIfMissing('employees', 'linked_rider_id', 'TEXT REFERENCES riders(id) ON DELETE SET NULL');

  // Customers: customer codes, short name, full address metadata, separate bottle tracking
  addColumnIfMissing('customers', 'customer_code', "TEXT NOT NULL DEFAULT ''");
  addColumnIfMissing('customers', 'short_name', "TEXT NOT NULL DEFAULT ''");
  addColumnIfMissing('customers', 'whatsapp', "TEXT NOT NULL DEFAULT ''");
  addColumnIfMissing('customers', 'area', "TEXT NOT NULL DEFAULT ''");
  addColumnIfMissing('customers', 'house_no', "TEXT NOT NULL DEFAULT ''");
  addColumnIfMissing('customers', 'landmark', "TEXT NOT NULL DEFAULT ''");
  addColumnIfMissing('customers', 'maps_url', "TEXT NOT NULL DEFAULT ''");
  addColumnIfMissing('customers', 'bottle_ownership_type', "TEXT NOT NULL DEFAULT 'customer_owned'");
  addColumnIfMissing('customers', 'plant_bottles_held', 'INTEGER NOT NULL DEFAULT 0');
  addColumnIfMissing('customers', 'bottle_deposit', 'REAL NOT NULL DEFAULT 0');
  addColumnIfMissing('customers', 'bottle_preference', "TEXT NOT NULL DEFAULT '19L'");
  addColumnIfMissing('customers', 'special_instructions', "TEXT NOT NULL DEFAULT ''");
  addColumnIfMissing('customers', 'opening_balance', 'REAL NOT NULL DEFAULT 0');

  // Sales: source, employee/rider attribution, cancel/refund lifecycle
  addColumnIfMissing('sales', 'sale_source', "TEXT NOT NULL DEFAULT 'counter'");
  addColumnIfMissing('sales', 'employee_id', 'TEXT REFERENCES employees(id) ON DELETE SET NULL');
  addColumnIfMissing('sales', 'rider_id', 'TEXT REFERENCES riders(id) ON DELETE SET NULL');
  addColumnIfMissing('sales', 'status', "TEXT NOT NULL DEFAULT 'completed'");
  addColumnIfMissing('sales', 'refund_amount', 'REAL NOT NULL DEFAULT 0');
  addColumnIfMissing('sales', 'cancelled_reason', "TEXT NOT NULL DEFAULT ''");
  addColumnIfMissing('sales', 'cancelled_at', 'TEXT');
  addColumnIfMissing('sales', 'updated_at', "TEXT NOT NULL DEFAULT ''");

  // Expenses: title, paid_to, status, receipt URL, approval
  addColumnIfMissing('expenses', 'title', "TEXT NOT NULL DEFAULT ''");
  addColumnIfMissing('expenses', 'paid_to', "TEXT NOT NULL DEFAULT ''");
  addColumnIfMissing('expenses', 'status', "TEXT NOT NULL DEFAULT 'paid'");
  addColumnIfMissing('expenses', 'receipt_url', "TEXT NOT NULL DEFAULT ''");
  addColumnIfMissing('expenses', 'approved_by', 'TEXT');
  addColumnIfMissing('expenses', 'source', "TEXT NOT NULL DEFAULT 'manual'");

  // Salary payments: link to unified expense row to avoid double-counting
  addColumnIfMissing('salary_payments', 'expense_id', 'TEXT REFERENCES expenses(id) ON DELETE SET NULL');
  addColumnIfMissing('salary_payments', 'designation_snapshot', "TEXT NOT NULL DEFAULT ''");

  // Deliveries: locations, schedules, priority, type, proof, reasons, price snapshot
  addColumnIfMissing('deliveries', 'location_id', 'TEXT');
  addColumnIfMissing('deliveries', 'schedule_id', 'TEXT');
  addColumnIfMissing('deliveries', 'priority', "TEXT NOT NULL DEFAULT 'normal'");
  addColumnIfMissing('deliveries', 'delivery_type', "TEXT NOT NULL DEFAULT 'one_time'");
  addColumnIfMissing('deliveries', 'scheduled_time', "TEXT NOT NULL DEFAULT ''");
  addColumnIfMissing('deliveries', 'bottle_requirement', "TEXT NOT NULL DEFAULT 'refill'");
  addColumnIfMissing('deliveries', 'special_instructions', "TEXT NOT NULL DEFAULT ''");
  addColumnIfMissing('deliveries', 'failure_reason', "TEXT NOT NULL DEFAULT ''");
  addColumnIfMissing('deliveries', 'issue_notes', "TEXT NOT NULL DEFAULT ''");
  addColumnIfMissing('deliveries', 'proof_note', "TEXT NOT NULL DEFAULT ''");
  addColumnIfMissing('deliveries', 'proof_photo', "TEXT NOT NULL DEFAULT ''");
  addColumnIfMissing('deliveries', 'completed_at', 'TEXT');
  addColumnIfMissing('deliveries', 'water_unit_price', 'REAL');
  addColumnIfMissing('deliveries', 'bottle_unit_price', 'REAL');

  // New tables
  db.exec(`
    CREATE TABLE IF NOT EXISTS customer_locations (
      id TEXT PRIMARY KEY,
      plant_id TEXT NOT NULL REFERENCES plants(id) ON DELETE RESTRICT,
      customer_id TEXT NOT NULL REFERENCES customers(id) ON DELETE CASCADE,
      location_code TEXT NOT NULL,
      label TEXT NOT NULL DEFAULT 'Primary',
      short_name TEXT NOT NULL DEFAULT '',
      location_type TEXT NOT NULL DEFAULT 'home',
      address TEXT NOT NULL DEFAULT '',
      area TEXT NOT NULL DEFAULT '',
      house_no TEXT NOT NULL DEFAULT '',
      landmark TEXT NOT NULL DEFAULT '',
      contact_person TEXT NOT NULL DEFAULT '',
      contact_phone TEXT NOT NULL DEFAULT '',
      maps_url TEXT NOT NULL DEFAULT '',
      lat REAL,
      lng REAL,
      instructions TEXT NOT NULL DEFAULT '',
      is_primary INTEGER NOT NULL DEFAULT 0,
      status TEXT NOT NULL CHECK (status IN ('active', 'inactive')) DEFAULT 'active',
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL,
      UNIQUE(plant_id, location_code)
    );
    CREATE INDEX IF NOT EXISTS idx_cust_loc_customer ON customer_locations(customer_id);
    CREATE INDEX IF NOT EXISTS idx_cust_loc_plant ON customer_locations(plant_id);

    CREATE TABLE IF NOT EXISTS delivery_schedules (
      id TEXT PRIMARY KEY,
      plant_id TEXT NOT NULL REFERENCES plants(id) ON DELETE RESTRICT,
      customer_id TEXT NOT NULL REFERENCES customers(id) ON DELETE CASCADE,
      location_id TEXT REFERENCES customer_locations(id) ON DELETE SET NULL,
      rider_id TEXT REFERENCES riders(id) ON DELETE SET NULL,
      frequency TEXT NOT NULL CHECK (frequency IN ('one_time', 'daily', 'weekly', 'selected_weekdays', 'specific_dates', 'custom')) DEFAULT 'daily',
      weekdays_json TEXT NOT NULL DEFAULT '[]',
      specific_dates_json TEXT NOT NULL DEFAULT '[]',
      interval_days INTEGER NOT NULL DEFAULT 1,
      start_date TEXT NOT NULL,
      end_date TEXT,
      preferred_time TEXT NOT NULL DEFAULT '',
      water_qty INTEGER NOT NULL DEFAULT 1,
      bottle_qty INTEGER NOT NULL DEFAULT 0,
      priority TEXT NOT NULL CHECK (priority IN ('normal', 'urgent')) DEFAULT 'normal',
      delivery_type TEXT NOT NULL DEFAULT 'daily',
      bottle_requirement TEXT NOT NULL DEFAULT 'refill',
      instructions TEXT NOT NULL DEFAULT '',
      status TEXT NOT NULL CHECK (status IN ('active', 'paused', 'cancelled')) DEFAULT 'active',
      created_by TEXT,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );
    CREATE INDEX IF NOT EXISTS idx_sched_plant_status ON delivery_schedules(plant_id, status);
    CREATE INDEX IF NOT EXISTS idx_sched_customer ON delivery_schedules(customer_id);

    CREATE TABLE IF NOT EXISTS delivery_status_history (
      id TEXT PRIMARY KEY,
      plant_id TEXT NOT NULL REFERENCES plants(id) ON DELETE RESTRICT,
      delivery_id TEXT NOT NULL REFERENCES deliveries(id) ON DELETE CASCADE,
      previous_status TEXT,
      new_status TEXT NOT NULL,
      reason TEXT NOT NULL DEFAULT '',
      notes TEXT NOT NULL DEFAULT '',
      changed_by TEXT,
      changed_by_name TEXT NOT NULL DEFAULT '',
      created_at TEXT NOT NULL
    );
    CREATE INDEX IF NOT EXISTS idx_deliv_hist_delivery ON delivery_status_history(delivery_id);

    CREATE TABLE IF NOT EXISTS other_income (
      id TEXT PRIMARY KEY,
      plant_id TEXT NOT NULL REFERENCES plants(id) ON DELETE RESTRICT,
      title TEXT NOT NULL,
      category TEXT NOT NULL DEFAULT 'Other',
      amount REAL NOT NULL,
      income_date TEXT NOT NULL,
      payment_method TEXT NOT NULL DEFAULT 'cash',
      received_from TEXT NOT NULL DEFAULT '',
      notes TEXT NOT NULL DEFAULT '',
      created_by TEXT,
      created_at TEXT NOT NULL
    );
    CREATE INDEX IF NOT EXISTS idx_other_income_plant_date ON other_income(plant_id, income_date);
  `);

  // Prevent duplicate scheduled delivery generation
  db.exec(`
    CREATE UNIQUE INDEX IF NOT EXISTS idx_deliveries_unique_schedule_date
    ON deliveries(plant_id, schedule_id, scheduled_date)
    WHERE schedule_id IS NOT NULL;
  `);

  // Backfill sales.sale_source from channel
  db.prepare(`UPDATE sales SET sale_source = 'home_delivery' WHERE channel = 'delivery' AND sale_source = 'counter'`).run();
  db.prepare(`UPDATE sales SET updated_at = created_at WHERE updated_at = ''`).run();
  db.prepare(`UPDATE expenses SET title = category WHERE title = ''`).run();

  // Backfill employees.designation from role
  const empRows = db.prepare(`SELECT id, role, designation FROM employees`).all() as Array<{ id: string; role: string; designation: string }>;
  for (const e of empRows) {
    if (!e.designation || e.designation === 'Other') {
      const r = (e.role || '').toLowerCase();
      let des = e.role || 'Other';
      if (r.includes('rider')) des = 'Rider';
      else if (r.includes('manager')) des = 'Manager';
      else if (r.includes('account')) des = 'Accountant';
      else if (r.includes('cashier')) des = 'Cashier';
      else if (r.includes('operator')) des = 'Plant Operator';
      else if (r.includes('delivery')) des = 'Delivery Staff';
      else if (r.includes('sales')) des = 'Sales Staff';
      db.prepare(`UPDATE employees SET designation = ? WHERE id = ?`).run(des, e.id);
    }
  }

  // Non-destructive backfill: ensure every existing rider has a linked unified employee row
  const riders = db.prepare(`SELECT * FROM riders`).all() as Array<{
    id: string; plant_id: string; user_id: string | null; name: string; phone: string;
    address: string; cnic: string; joining_date: string; salary: number; area: string;
    profile_picture: string; status: string; created_at: string; updated_at: string;
  }>;
  for (const r of riders) {
    const linked = db.prepare(`SELECT id FROM employees WHERE linked_rider_id = ?`).get(r.id) as { id: string } | undefined;
    if (linked) continue;
    // Try matching by user_id first so we don't duplicate
    if (r.user_id) {
      const byUser = db.prepare(`SELECT id FROM employees WHERE user_id = ? AND plant_id = ?`).get(r.user_id, r.plant_id) as { id: string } | undefined;
      if (byUser) {
        db.prepare(`UPDATE employees SET linked_rider_id = ?, designation = 'Rider', area = ?, cnic = ?, address = ?, profile_picture = ? WHERE id = ?`).run(
          r.id, r.area || '', r.cnic || '', r.address || '', r.profile_picture || '', byUser.id
        );
        continue;
      }
    }
    db.prepare(`
      INSERT INTO employees (id, plant_id, user_id, name, role, designation, phone, email, address, profile_picture, area, cnic, linked_rider_id, salary, advance_balance, joining_date, status, notes, created_at, updated_at)
      VALUES (?, ?, ?, ?, 'Rider', 'Rider', ?, '', ?, ?, ?, ?, ?, ?, 0, ?, ?, 'Migrated from legacy rider record', ?, ?)
    `).run(
      newId('emp'), r.plant_id, r.user_id, r.name, r.phone, r.address || '', r.profile_picture || '',
      r.area || '', r.cnic || '', r.id, r.salary || 0, r.joining_date || now.slice(0, 10), r.status || 'active', r.created_at || now, r.updated_at || now
    );
  }

  // Backfill customer codes & default primary location per customer
  const plants = db.prepare(`SELECT id FROM plants`).all() as Array<{ id: string }>;
  for (const p of plants) {
    const custs = db.prepare(`SELECT * FROM customers WHERE plant_id = ? ORDER BY created_at ASC`).all(p.id) as Array<{
      id: string; name: string; phone: string; address: string; area: string; house_no: string;
      landmark: string; maps_url: string; lat: number | null; lng: number | null;
      customer_type: string; customer_code: string; short_name: string; special_instructions: string;
    }>;
    let cSeq = 0;
    for (const c of custs) {
      const m = /^CUS-(\d+)$/.exec(c.customer_code || '');
      if (m) cSeq = Math.max(cSeq, Number(m[1]));
    }
    let lSeq = 0;
    const locs = db.prepare(`SELECT location_code FROM customer_locations WHERE plant_id = ?`).all(p.id) as Array<{ location_code: string }>;
    for (const l of locs) {
      const m = /^LOC-(\d+)$/.exec(l.location_code || '');
      if (m) lSeq = Math.max(lSeq, Number(m[1]));
    }
    for (const c of custs) {
      if (!c.customer_code) {
        cSeq += 1;
        const code = `CUS-${String(cSeq).padStart(4, '0')}`;
        db.prepare(`UPDATE customers SET customer_code = ?, short_name = CASE WHEN short_name = '' THEN ? ELSE short_name END WHERE id = ?`).run(
          code, c.name, c.id
        );
      }
      const existingLoc = db.prepare(`SELECT id FROM customer_locations WHERE customer_id = ? LIMIT 1`).get(c.id) as { id: string } | undefined;
      if (!existingLoc) {
        lSeq += 1;
        const lCode = `LOC-${String(lSeq).padStart(4, '0')}`;
        db.prepare(`
          INSERT INTO customer_locations (id, plant_id, customer_id, location_code, label, short_name, location_type, address, area, house_no, landmark, contact_person, contact_phone, maps_url, lat, lng, instructions, is_primary, status, created_at, updated_at)
          VALUES (?, ?, ?, ?, 'Primary', ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1, 'active', ?, ?)
        `).run(
          newId('loc'), p.id, c.id, lCode, c.short_name || c.name,
          c.customer_type === 'office' ? 'office' : c.customer_type === 'shop' ? 'shop' : 'home',
          c.address || '', c.area || '', c.house_no || '', c.landmark || '',
          c.name, c.phone, c.maps_url || '', c.lat, c.lng, c.special_instructions || '', now, now
        );
      }
    }
  }
}

backupDatabaseOnce();
initSchema();
migrateSchemaV2();


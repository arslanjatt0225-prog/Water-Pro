import crypto from 'node:crypto';
import { db, newId } from './db.ts';
import type { AuthUser } from './auth.ts';

export function todayISO(): string {
  return new Date().toISOString().slice(0, 10);
}

export function addDaysISO(dateISO: string, days: number): string {
  const d = new Date(dateISO.length === 10 ? `${dateISO}T12:00:00Z` : dateISO);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

export function resolveDateRange(range?: string, from?: string, to?: string): { start: string; end: string } {
  const now = new Date();
  const today = now.toISOString().slice(0, 10);

  switch (range) {
    case 'today':
      return { start: today, end: today };
    case 'yesterday': {
      const y = addDaysISO(today, -1);
      return { start: y, end: y };
    }
    case 'last_7':
      return { start: addDaysISO(today, -6), end: today };
    case 'last_30':
      return { start: addDaysISO(today, -29), end: today };
    case 'this_month': {
      const start = `${today.slice(0, 7)}-01`;
      return { start, end: today };
    }
    case 'prev_month': {
      const d = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - 1, 1));
      const start = d.toISOString().slice(0, 10);
      const endD = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 0));
      const end = endD.toISOString().slice(0, 10);
      return { start, end };
    }
    case 'custom':
      if (from && to && /^\d{4}-\d{2}-\d{2}$/.test(from) && /^\d{4}-\d{2}-\d{2}$/.test(to)) {
        return { start: from, end: to };
      }
      return { start: addDaysISO(today, -29), end: today };
    default:
      return { start: `${today.slice(0, 7)}-01`, end: today };
  }
}

export function calculateSubscription(params: {
  monthlyPrice: number;
  yearlyPrice: number;
  billingCycle: 'monthly' | 'yearly';
  isTrial?: boolean;
  trialDays?: number;
  startDate?: string;
  discountType?: 'none' | 'percentage' | 'fixed';
  discountValue?: number;
}): {
  startDate: string;
  endDate: string;
  nextRenewalDate: string;
  originalPrice: number;
  discountAmount: number;
  finalAmount: number;
} {
  const startDate = params.startDate && /^\d{4}-\d{2}-\d{2}$/.test(params.startDate)
    ? params.startDate
    : todayISO();

  if (params.isTrial) {
    const days = Math.max(1, params.trialDays || 7);
    const endDate = addDaysISO(startDate, days);
    return {
      startDate,
      endDate,
      nextRenewalDate: endDate,
      originalPrice: 0,
      discountAmount: 0,
      finalAmount: 0,
    };
  }

  const originalPrice = params.billingCycle === 'yearly' ? params.yearlyPrice : params.monthlyPrice;
  const durationDays = params.billingCycle === 'yearly' ? 365 : 30;
  const dType = params.discountType || 'none';
  const dVal = Math.max(0, Number(params.discountValue || 0));

  let discountAmount = 0;
  if (dType === 'percentage') {
    discountAmount = Math.min(originalPrice, Math.round((originalPrice * Math.min(100, dVal)) / 100));
  } else if (dType === 'fixed') {
    discountAmount = Math.min(originalPrice, Math.round(dVal));
  }

  const finalAmount = Math.max(0, originalPrice - discountAmount);
  const endDate = addDaysISO(startDate, durationDays);

  return {
    startDate,
    endDate,
    nextRenewalDate: endDate,
    originalPrice,
    discountAmount,
    finalAmount,
  };
}

export function nextInvoiceNo(plantId: string): string {
  const plant = db.prepare('SELECT invoice_prefix FROM plants WHERE id = ?').get(plantId) as { invoice_prefix: string } | undefined;
  const prefix = (plant?.invoice_prefix || 'INV').replace(/[^A-Za-z0-9]/g, '').slice(0, 8) || 'INV';
  const row = db.prepare('SELECT COUNT(*) as c FROM sales WHERE plant_id = ?').get(plantId) as { c: number };
  const datePart = todayISO().replace(/-/g, '').slice(2);
  return `${prefix}-${datePart}-${String(row.c + 1).padStart(4, '0')}`;
}

export function nextOrderNo(plantId: string): string {
  const row = db.prepare('SELECT COUNT(*) as c FROM deliveries WHERE plant_id = ?').get(plantId) as { c: number };
  const datePart = todayISO().replace(/-/g, '').slice(2);
  return `ORD-${datePart}-${String(row.c + 1).padStart(4, '0')}`;
}

export function logAudit(params: {
  plantId: string | null;
  actor: AuthUser | null;
  action: string;
  entityType: string;
  entityId?: string;
  details?: Record<string, unknown>;
  ip?: string;
}): void {
  db.prepare(`
    INSERT INTO audit_logs (id, plant_id, actor_id, actor_name, actor_role, action, entity_type, entity_id, details_json, ip_address, created_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `).run(
    newId('aud'),
    params.plantId,
    params.actor?.id || null,
    params.actor?.name || 'System',
    params.actor?.role || 'system',
    params.action,
    params.entityType,
    params.entityId || null,
    JSON.stringify(params.details || {}),
    (params.ip || '').slice(0, 64),
    new Date().toISOString()
  );
}

export function recordLedgerEntry(params: {
  plantId: string;
  entryDate: string;
  account: string;
  debit: number;
  credit: number;
  description: string;
  refType: string;
  refId: string;
}): void {
  db.prepare(`
    INSERT INTO ledger_entries (id, plant_id, entry_date, account, debit, credit, description, ref_type, ref_id, created_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `).run(
    newId('ldg'),
    params.plantId,
    params.entryDate,
    params.account,
    Math.max(0, Number(params.debit || 0)),
    Math.max(0, Number(params.credit || 0)),
    params.description.slice(0, 240),
    params.refType,
    params.refId,
    new Date().toISOString()
  );
}

export function createNotification(params: {
  plantId: string | null;
  userId?: string | null;
  title: string;
  message: string;
  type?: 'info' | 'warning' | 'success' | 'alert';
  channel?: 'in_app' | 'whatsapp';
}): void {
  const isWhatsapp = params.channel === 'whatsapp';
  const whatsappConfigured = Boolean(process.env.WHATSAPP_API_URL && process.env.WHATSAPP_API_TOKEN);
  // Never falsely claim WhatsApp delivery unless provider credentials exist & confirm
  const deliveryStatus = isWhatsapp
    ? (whatsappConfigured ? 'pending_provider' : 'not_configured')
    : 'delivered';
  db.prepare(`
    INSERT INTO notifications (id, plant_id, user_id, title, message, type, channel, delivery_status, is_read, created_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, 0, ?)
  `).run(
    newId('ntf'),
    params.plantId,
    params.userId || null,
    params.title.slice(0, 140),
    params.message.slice(0, 500),
    params.type || 'info',
    params.channel || 'in_app',
    deliveryStatus,
    new Date().toISOString()
  );
}

export function getIntegrationStatus() {
  return {
    database: {
      engine: 'sqlite_persistent',
      status: 'connected',
      mongoConfigured: Boolean(process.env.MONGODB_URI),
    },
    googleMaps: {
      configured: Boolean(process.env.GOOGLE_MAPS_API_KEY || process.env.VITE_GOOGLE_MAPS_API_KEY),
      directionsLinksAvailable: true,
    },
    whatsapp: {
      configured: Boolean(process.env.WHATSAPP_API_URL && process.env.WHATSAPP_API_TOKEN),
    },
  };
}

export function safeErrorMessage(err: unknown): string {
  if (err && typeof err === 'object' && 'message' in err && typeof (err as Error).message === 'string') {
    return (err as Error).message;
  }
  return 'An unexpected error occurred';
}

export const EXPENSE_CATEGORIES = [
  'Electricity Bill',
  'Employee Salaries',
  'Rider Salaries',
  'Fuel',
  'Plant Rent',
  'Filter Replacement',
  'Plant Maintenance',
  'Bottle Purchases',
  'Bottle Caps',
  'Packaging',
  'Internet',
  'Transportation',
  'Miscellaneous',
] as const;

export const EMPLOYEE_DESIGNATIONS = [
  'Rider',
  'Manager',
  'Accountant',
  'Cashier',
  'Plant Operator',
  'Delivery Staff',
  'Sales Staff',
  'Other',
] as const;

export const RIDER_DESIGNATIONS = new Set<string>(['Rider', 'Delivery Staff']);

export function generateTempPassword(length = 12): string {
  const upper = 'ABCDEFGHJKLMNPQRSTUVWXYZ';
  const lower = 'abcdefghijkmnopqrstuvwxyz';
  const digits = '23456789';
  const symbols = '!@#$%&*';
  const all = upper + lower + digits + symbols;
  const pick = (pool: string) => pool[crypto.randomInt(0, pool.length)];
  const chars = [pick(upper), pick(lower), pick(digits), pick(symbols)];
  while (chars.length < Math.max(10, length)) {
    chars.push(pick(all));
  }
  // Fisher-Yates shuffle using CSPRNG
  for (let i = chars.length - 1; i > 0; i -= 1) {
    const j = crypto.randomInt(0, i + 1);
    const tmp = chars[i];
    chars[i] = chars[j];
    chars[j] = tmp;
  }
  return chars.join('');
}

export function normalizeEmail(raw?: string | null): string {
  return String(raw || '').trim().toLowerCase();
}

export function normalizePhone(raw?: string | null): string {
  const cleaned = String(raw || '').trim().replace(/[\s\-().\/]+/g, '');
  if (!cleaned) return '';
  const hasPlus = cleaned.startsWith('+');
  let digits = cleaned.replace(/\D/g, '');
  if (!digits) return '';
  // Normalize common international prefixes for Pakistan (+92 / 0092 / 92xxxxxxxxxx -> 0xxxxxxxxxx)
  if (digits.startsWith('0092') && digits.length === 14) {
    digits = `0${digits.slice(4)}`;
  } else if (digits.startsWith('92') && digits.length === 12) {
    digits = `0${digits.slice(2)}`;
  } else if (hasPlus && digits.startsWith('0')) {
    digits = digits.slice(1);
  }
  return digits;
}

export function isLikelyEmail(raw?: string | null): boolean {
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(String(raw || '').trim());
}

export function findUserByPhone(rawPhone: string, excludeUserId?: string): {
  id: string;
  plant_id: string | null;
  name: string;
  email: string;
  phone: string;
  role: string;
  is_active: number;
} | undefined {
  const target = normalizePhone(rawPhone);
  if (target.length < 7) return undefined;
  const rows = db.prepare(`
    SELECT id, plant_id, name, email, phone, role, is_active
    FROM users WHERE phone IS NOT NULL AND TRIM(phone) != ''
  `).all() as Array<{
    id: string; plant_id: string | null; name: string; email: string;
    phone: string; role: string; is_active: number;
  }>;
  return rows.find((r) => (!excludeUserId || r.id !== excludeUserId) && normalizePhone(r.phone) === target);
}

export function isSafeHttpUrl(raw?: string | null): boolean {
  const val = String(raw || '').trim();
  if (!val) return true;
  try {
    const parsed = new URL(val);
    return parsed.protocol === 'https:' || parsed.protocol === 'http:';
  } catch {
    return false;
  }
}

export function isSafeImageInput(raw?: string | null): boolean {
  const val = String(raw || '').trim();
  if (!val) return true;
  if (val.length > 360_000) return false;
  if (/^data:image\/(png|jpeg|jpg|webp|gif);base64,[A-Za-z0-9+/=]+$/.test(val)) {
    return true;
  }
  return isSafeHttpUrl(val);
}

export function nextCustomerCode(plantId: string): string {
  const rows = db.prepare('SELECT customer_code FROM customers WHERE plant_id = ?').all(plantId) as Array<{ customer_code: string }>;
  let maxNum = 0;
  for (const r of rows) {
    const m = /^CUS-(\d+)$/.exec(r.customer_code || '');
    if (m) maxNum = Math.max(maxNum, Number(m[1]));
  }
  return `CUS-${String(maxNum + 1).padStart(4, '0')}`;
}

export function nextLocationCode(plantId: string): string {
  const rows = db.prepare('SELECT location_code FROM customer_locations WHERE plant_id = ?').all(plantId) as Array<{ location_code: string }>;
  let maxNum = 0;
  for (const r of rows) {
    const m = /^LOC-(\d+)$/.exec(r.location_code || '');
    if (m) maxNum = Math.max(maxNum, Number(m[1]));
  }
  return `LOC-${String(maxNum + 1).padStart(4, '0')}`;
}

export function ensureLinkedRiderForEmployee(params: {
  plantId: string;
  employeeId: string;
  userId: string | null;
  name: string;
  phone: string;
  address: string;
  cnic: string;
  area: string;
  salary: number;
  joiningDate: string;
  profilePicture: string;
  designation: string;
  status: 'active' | 'inactive';
  existingLinkedRiderId?: string | null;
}): string | null {
  const now = new Date().toISOString();
  const isRider = RIDER_DESIGNATIONS.has(params.designation);
  let riderId = params.existingLinkedRiderId || null;

  if (!riderId) {
    const empRow = db.prepare('SELECT linked_rider_id FROM employees WHERE id = ? AND plant_id = ?')
      .get(params.employeeId, params.plantId) as { linked_rider_id: string | null } | undefined;
    riderId = empRow?.linked_rider_id || null;
  }

  if (riderId) {
    const riderExists = db.prepare('SELECT id FROM riders WHERE id = ? AND plant_id = ?')
      .get(riderId, params.plantId) as { id: string } | undefined;
    if (riderExists) {
      // Clear user_id conflict if another rider row accidentally holds the same userId
      if (params.userId) {
        db.prepare('UPDATE riders SET user_id = NULL WHERE user_id = ? AND id != ?').run(params.userId, riderId);
      }
      db.prepare(`
        UPDATE riders
        SET user_id = ?, name = ?, phone = ?, address = ?, cnic = ?, area = ?,
            salary = ?, joining_date = ?, profile_picture = ?, status = ?, updated_at = ?
        WHERE id = ? AND plant_id = ?
      `).run(
        params.userId,
        params.name,
        params.phone,
        params.address,
        params.cnic,
        params.area,
        params.salary,
        params.joiningDate,
        params.profilePicture,
        isRider ? params.status : 'inactive',
        now,
        riderId,
        params.plantId,
      );
      return riderId;
    }
    riderId = null;
  }

  if (!isRider) {
    return null;
  }

  const newRiderId = newId('rdr');
  if (params.userId) {
    db.prepare('UPDATE riders SET user_id = NULL WHERE user_id = ?').run(params.userId);
  }
  db.prepare(`
    INSERT INTO riders (
      id, plant_id, user_id, name, phone, address, cnic, joining_date,
      salary, area, profile_picture, status, created_at, updated_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `).run(
    newRiderId,
    params.plantId,
    params.userId,
    params.name,
    params.phone,
    params.address,
    params.cnic,
    params.joiningDate,
    params.salary,
    params.area,
    params.profilePicture,
    params.status,
    now,
    now,
  );
  db.prepare('UPDATE employees SET linked_rider_id = ?, updated_at = ? WHERE id = ? AND plant_id = ?')
    .run(newRiderId, now, params.employeeId, params.plantId);
  return newRiderId;
}


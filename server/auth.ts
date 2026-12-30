import crypto from 'node:crypto';
import type { Request, Response, NextFunction } from 'express';
import { db, newId } from './db.ts';

// Runtime-only signing secret if JWT_SECRET is not set in env (no hardcoded literal secrets).
const RUNTIME_SECRET = process.env.JWT_SECRET && process.env.JWT_SECRET.length >= 16
  ? process.env.JWT_SECRET
  : crypto.randomBytes(32).toString('hex');

export type Role = 'super_admin' | 'plant_admin' | 'manager' | 'accountant' | 'rider' | 'staff';

export const ALL_PERMISSIONS = [
  'view_dashboard',
  'manage_customers',
  'create_sales',
  'manage_deliveries',
  'manage_riders',
  'manage_inventory',
  'manage_expenses',
  'manage_employees',
  'manage_suppliers',
  'manage_accounting',
  'view_reports',
  'manage_settings',
] as const;

export type Permission = typeof ALL_PERMISSIONS[number];

export const DEFAULT_ROLE_PERMISSIONS: Record<Role, Permission[]> = {
  super_admin: [...ALL_PERMISSIONS],
  plant_admin: [...ALL_PERMISSIONS],
  manager: [
    'view_dashboard',
    'manage_customers',
    'create_sales',
    'manage_deliveries',
    'manage_riders',
    'manage_inventory',
    'manage_expenses',
    'view_reports',
  ],
  accountant: [
    'view_dashboard',
    'manage_expenses',
    'manage_suppliers',
    'manage_accounting',
    'view_reports',
  ],
  rider: ['manage_deliveries'],
  staff: ['view_dashboard', 'manage_customers', 'create_sales', 'manage_inventory'],
};

export interface AuthUser {
  id: string;
  plantId: string | null;
  name: string;
  email: string;
  phone: string;
  role: Role;
  permissions: Permission[];
  isActive: boolean;
  mustChangePassword: boolean;
}

declare global {
  namespace Express {
    interface Request {
      user?: AuthUser;
      plantId?: string;
    }
  }
}

export function hashPassword(password: string): string {
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(password, salt, 64).toString('hex');
  return `${salt}:${derived}`;
}

export function verifyPassword(password: string, storedHash: string): boolean {
  const parts = storedHash.split(':');
  if (parts.length !== 2) return false;
  const [salt, keyHex] = parts;
  if (!salt || !keyHex) return false;
  try {
    const keyBuf = Buffer.from(keyHex, 'hex');
    const derived = crypto.scryptSync(password, salt, keyBuf.length);
    if (keyBuf.length !== derived.length) return false;
    return crypto.timingSafeEqual(keyBuf, derived);
  } catch {
    return false;
  }
}

export function hashToken(token: string): string {
  return crypto.createHash('sha256').update(token).digest('hex');
}

function base64UrlEncode(input: string | Buffer): string {
  return Buffer.from(input)
    .toString('base64')
    .replace(/=/g, '')
    .replace(/\+/g, '-')
    .replace(/\//g, '_');
}

function base64UrlDecode(input: string): string {
  const normalized = input.replace(/-/g, '+').replace(/_/g, '/');
  const pad = normalized.length % 4 === 0 ? '' : '='.repeat(4 - (normalized.length % 4));
  return Buffer.from(normalized + pad, 'base64').toString('utf8');
}

export function signAccessToken(payload: { sub: string; role: Role; plantId: string | null }, expiresInSeconds = 3600): string {
  const header = base64UrlEncode(JSON.stringify({ alg: 'HS256', typ: 'JWT' }));
  const nowSec = Math.floor(Date.now() / 1000);
  const body = base64UrlEncode(JSON.stringify({
    ...payload,
    iat: nowSec,
    exp: nowSec + expiresInSeconds,
  }));
  const signature = crypto
    .createHmac('sha256', RUNTIME_SECRET)
    .update(`${header}.${body}`)
    .digest();
  return `${header}.${body}.${base64UrlEncode(signature)}`;
}

export function verifyAccessToken(token: string): { sub: string; role: Role; plantId: string | null; exp: number } | null {
  try {
    const parts = token.split('.');
    if (parts.length !== 3) return null;
    const [header, body, sig] = parts;
    const expected = base64UrlEncode(
      crypto.createHmac('sha256', RUNTIME_SECRET).update(`${header}.${body}`).digest()
    );
    const sigBuf = Buffer.from(sig);
    const expBuf = Buffer.from(expected);
    if (sigBuf.length !== expBuf.length || !crypto.timingSafeEqual(sigBuf, expBuf)) {
      return null;
    }
    const decoded = JSON.parse(base64UrlDecode(body));
    if (!decoded || typeof decoded.sub !== 'string' || typeof decoded.exp !== 'number') {
      return null;
    }
    if (decoded.exp < Math.floor(Date.now() / 1000)) {
      return null;
    }
    return decoded;
  } catch {
    return null;
  }
}

export function createRefreshSession(userId: string, rememberMe: boolean, userAgent: string): { rawToken: string; expiresAt: string } {
  const rawToken = crypto.randomBytes(32).toString('hex');
  const tokenHash = hashToken(rawToken);
  const ttlMs = (rememberMe ? 30 : 1) * 24 * 60 * 60 * 1000;
  const expiresAt = new Date(Date.now() + ttlMs).toISOString();
  db.prepare(`
    INSERT INTO sessions (id, user_id, refresh_token_hash, remember_me, user_agent, expires_at, created_at)
    VALUES (?, ?, ?, ?, ?, ?, ?)
  `).run(newId('ses'), userId, tokenHash, rememberMe ? 1 : 0, userAgent.slice(0, 200), expiresAt, new Date().toISOString());
  return { rawToken, expiresAt };
}

export function setRefreshCookie(res: Response, rawToken: string, rememberMe: boolean): void {
  const maxAge = (rememberMe ? 30 : 1) * 24 * 60 * 60;
  res.setHeader(
    'Set-Cookie',
    `af_refresh=${encodeURIComponent(rawToken)}; Path=/api/auth; Max-Age=${maxAge}; HttpOnly; Secure; SameSite=None; Partitioned`
  );
}

export function clearRefreshCookie(res: Response): void {
  res.setHeader(
    'Set-Cookie',
    'af_refresh=; Path=/api/auth; Max-Age=0; HttpOnly; Secure; SameSite=None; Partitioned'
  );
}

export function parseCookie(req: Request, name: string): string | null {
  const header = req.headers.cookie;
  if (!header) return null;
  const parts = header.split(';');
  for (const part of parts) {
    const idx = part.indexOf('=');
    if (idx === -1) continue;
    const key = part.slice(0, idx).trim();
    if (key === name) {
      return decodeURIComponent(part.slice(idx + 1).trim());
    }
  }
  return null;
}

export function verifyCookieCsrf(req: Request): boolean {
  const xrw = req.headers['x-requested-with'];
  if (xrw === 'AquaFlow') return true;
  const origin = req.headers.origin;
  const host = (req.headers['x-forwarded-host'] as string | undefined) || req.headers.host;
  if (origin && host) {
    try {
      const originHost = new URL(origin).host;
      return originHost === host.split(',')[0].trim();
    } catch {
      return false;
    }
  }
  return false;
}

export function loadUserById(userId: string): AuthUser | null {
  const row = db.prepare(`
    SELECT id, plant_id, name, email, phone, role, permissions_json, is_active, COALESCE(must_change_password, 0) as must_change_password
    FROM users WHERE id = ?
  `).get(userId) as {
    id: string;
    plant_id: string | null;
    name: string;
    email: string;
    phone: string;
    role: Role;
    permissions_json: string;
    is_active: number;
    must_change_password: number;
  } | undefined;
  if (!row || row.is_active !== 1) return null;
  let perms: Permission[] = [];
  try {
    const parsed = JSON.parse(row.permissions_json || '[]');
    if (Array.isArray(parsed)) perms = parsed;
  } catch {
    perms = DEFAULT_ROLE_PERMISSIONS[row.role] || [];
  }
  return {
    id: row.id,
    plantId: row.plant_id,
    name: row.name,
    email: row.email,
    phone: row.phone,
    role: row.role,
    permissions: row.role === 'super_admin' || row.role === 'plant_admin' ? [...ALL_PERMISSIONS] : perms,
    isActive: row.is_active === 1,
    mustChangePassword: row.must_change_password === 1,
  };
}

export function authenticate(req: Request, res: Response, next: NextFunction): void {
  const authHeader = req.headers.authorization;
  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    res.status(401).json({ error: 'Authentication required' });
    return;
  }
  const token = authHeader.slice(7).trim();
  const payload = verifyAccessToken(token);
  if (!payload) {
    res.status(401).json({ error: 'Session expired or invalid' });
    return;
  }
  // Always load live role, permissions, plant_id & active flag from DB
  const user = loadUserById(payload.sub);
  if (!user) {
    res.status(401).json({ error: 'Account inactive or not found' });
    return;
  }
  req.user = user;
  next();
}

export function requireSuperAdmin(req: Request, res: Response, next: NextFunction): void {
  if (!req.user || req.user.role !== 'super_admin') {
    res.status(403).json({ error: 'Super Admin access required' });
    return;
  }
  if (req.user.mustChangePassword) {
    res.status(403).json({
      error: 'You must change your temporary password before continuing.',
      code: 'PASSWORD_CHANGE_REQUIRED',
    });
    return;
  }
  next();
}

export function requirePlantAccess(req: Request, res: Response, next: NextFunction): void {
  if (!req.user) {
    res.status(401).json({ error: 'Authentication required' });
    return;
  }
  if (req.user.role === 'super_admin') {
    res.status(403).json({ error: 'Use Super Admin endpoints to manage platform resources' });
    return;
  }
  if (req.user.mustChangePassword) {
    res.status(403).json({
      error: 'You must change your temporary password before continuing.',
      code: 'PASSWORD_CHANGE_REQUIRED',
    });
    return;
  }
  if (!req.user.plantId) {
    res.status(403).json({ error: 'No plant assigned to this account' });
    return;
  }
  const plant = db.prepare('SELECT id, name, status FROM plants WHERE id = ?').get(req.user.plantId) as {
    id: string; name: string; status: string;
  } | undefined;
  if (!plant) {
    res.status(403).json({ error: 'Assigned plant not found' });
    return;
  }
  if (plant.status === 'suspended') {
    res.status(403).json({
      error: 'Your plant account is currently suspended. All records remain safely preserved. Contact platform administration to reactivate.',
      code: 'PLANT_SUSPENDED',
    });
    return;
  }
  if (plant.status === 'paused') {
    res.status(403).json({
      error: 'Your plant account is paused. Contact platform administration to resume.',
      code: 'PLANT_PAUSED',
    });
    return;
  }

  const sub = db.prepare(`
    SELECT id, status, end_date, grace_days FROM subscriptions WHERE plant_id = ?
  `).get(plant.id) as { id: string; status: string; end_date: string; grace_days: number } | undefined;

  if (!sub) {
    res.status(402).json({
      error: 'No active subscription found for this plant.',
      code: 'SUBSCRIPTION_MISSING',
    });
    return;
  }
  if (sub.status === 'suspended') {
    res.status(403).json({
      error: 'Your subscription is suspended. All business data is preserved.',
      code: 'SUBSCRIPTION_SUSPENDED',
    });
    return;
  }
  if (sub.status === 'paused') {
    res.status(403).json({
      error: 'Your subscription is currently paused.',
      code: 'SUBSCRIPTION_PAUSED',
    });
    return;
  }

  const graceEnd = new Date(sub.end_date);
  graceEnd.setUTCDate(graceEnd.getUTCDate() + (sub.grace_days || 0));
  if (new Date() > graceEnd || sub.status === 'expired') {
    if (sub.status !== 'expired') {
      db.prepare(`UPDATE subscriptions SET status = 'expired', updated_at = ? WHERE id = ?`).run(new Date().toISOString(), sub.id);
    }
    res.status(402).json({
      error: 'Your subscription has expired. All records remain safe; renew to restore access.',
      code: 'SUBSCRIPTION_EXPIRED',
    });
    return;
  }

  // Strictly bind tenant ID from verified DB user record
  req.plantId = plant.id;
  next();
}

export function requirePermission(permission: Permission) {
  return (req: Request, res: Response, next: NextFunction): void => {
    if (!req.user) {
      res.status(401).json({ error: 'Authentication required' });
      return;
    }
    if (req.user.role === 'plant_admin' || req.user.role === 'super_admin') {
      next();
      return;
    }
    if (!req.user.permissions.includes(permission)) {
      res.status(403).json({ error: `Permission denied: ${permission}` });
      return;
    }
    next();
  };
}

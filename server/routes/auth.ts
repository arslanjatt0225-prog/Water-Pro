import { Router } from 'express';
import crypto from 'node:crypto';
import { z } from 'zod';
import { db, newId, withTransaction } from '../db.ts';
import {
  authenticate,
  clearRefreshCookie,
  createRefreshSession,
  DEFAULT_ROLE_PERMISSIONS,
  hashPassword,
  hashToken,
  loadUserById,
  parseCookie,
  setRefreshCookie,
  signAccessToken,
  verifyCookieCsrf,
  verifyPassword,
} from '../auth.ts';
import {
  createNotification,
  findUserByPhone,
  isLikelyEmail,
  logAudit,
  normalizeEmail,
  normalizePhone,
  todayISO,
} from '../utils.ts';

export const authRouter = Router();

const setupSchema = z.object({
  name: z.string().trim().min(2).max(100),
  email: z.string().trim().email().max(160),
  password: z.string().min(8).max(128),
  platformName: z.string().trim().min(2).max(80).optional(),
});

const loginSchema = z.object({
  identifier: z.string().trim().min(1).max(160).optional(),
  email: z.string().trim().min(1).max(160).optional(),
  password: z.string().min(1).max(128),
  rememberMe: z.boolean().optional().default(false),
  portal: z.enum(['standard', 'super_admin']).optional().default('standard'),
}).refine((data) => Boolean((data.identifier || data.email || '').trim()), {
  message: 'Please enter your email address or mobile number.',
});

function getUserPayloadWithPlant(userId: string) {
  const user = loadUserById(userId);
  if (!user) return null;
  let plant: Record<string, unknown> | null = null;
  let subscription: Record<string, unknown> | null = null;
  if (user.plantId) {
    const p = db.prepare(`
      SELECT id, name, owner_name, admin_email, phone, address, city, logo_url, status,
             water_price, bottle_price, delivery_charge, invoice_prefix, invoice_footer,
             low_stock_threshold, filter_reminder_days, last_filter_replaced_at, whatsapp_enabled
      FROM plants WHERE id = ?
    `).get(user.plantId) as Record<string, unknown> | undefined;
    if (p) plant = p;

    const s = db.prepare(`
      SELECT s.id, s.plan_id, pl.name as plan_name, pl.code as plan_code, s.billing_cycle,
             s.status, s.start_date, s.end_date, s.next_renewal_date, s.grace_days,
             s.original_price, s.discount_type, s.discount_value, s.discount_amount, s.final_amount
      FROM subscriptions s
      JOIN plans pl ON pl.id = s.plan_id
      WHERE s.plant_id = ?
    `).get(user.plantId) as Record<string, unknown> | undefined;
    if (s) subscription = s;
  }
  return { user, plant, subscription };
}

authRouter.get('/status', (_req, res) => {
  const settings = db.prepare(`SELECT platform_name, currency FROM platform_settings WHERE id = 1`).get() as {
    platform_name: string; currency: string;
  } | undefined;

  res.json({
    platformName: settings?.platform_name || 'WaterPro',
    currency: settings?.currency || 'PKR',
  });
});

// Protected one-time Super Admin bootstrap (disabled publicly unless SUPER_ADMIN_SETUP_TOKEN is explicitly configured and matched)
authRouter.post('/setup', (req, res) => {
  const expectedToken = String(process.env.SUPER_ADMIN_SETUP_TOKEN || '').trim();
  const providedToken = String(req.headers['x-setup-token'] || '').trim();
  if (!expectedToken || !providedToken) {
    res.status(403).json({
      error: 'Public administrator registration is disabled.',
    });
    return;
  }
  const expBuf = Buffer.from(expectedToken);
  const provBuf = Buffer.from(providedToken);
  if (expBuf.length !== provBuf.length || !crypto.timingSafeEqual(expBuf, provBuf)) {
    res.status(403).json({
      error: 'Public administrator registration is disabled.',
    });
    return;
  }

  const parsed = setupSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid setup input' });
    return;
  }
  const { name, email, password, platformName } = parsed.data;
  const normalizedEmail = normalizeEmail(email);

  try {
    const result = withTransaction(() => {
      const existing = db.prepare(`SELECT COUNT(*) as c FROM users WHERE role = 'super_admin'`).get() as { c: number };
      if (existing.c > 0) {
        return null;
      }
      const now = new Date().toISOString();
      const userId = newId('usr');
      db.prepare(`
        INSERT INTO users (id, plant_id, name, email, phone, password_hash, role, permissions_json, is_active, created_at, updated_at)
        VALUES (?, NULL, ?, ?, '', ?, 'super_admin', ?, 1, ?, ?)
      `).run(userId, name, normalizedEmail, hashPassword(password), JSON.stringify(DEFAULT_ROLE_PERMISSIONS.super_admin), now, now);

      if (platformName) {
        db.prepare(`UPDATE platform_settings SET platform_name = ?, updated_at = ? WHERE id = 1`).run(platformName, now);
      }
      return userId;
    });

    if (!result) {
      res.status(409).json({ error: 'Platform administrator is already configured. Please sign in.' });
      return;
    }

    const sessionData = getUserPayloadWithPlant(result)!;
    const accessToken = signAccessToken({ sub: result, role: 'super_admin', plantId: null });
    const { rawToken } = createRefreshSession(result, true, req.headers['user-agent'] || '');
    setRefreshCookie(res, rawToken, true);

    logAudit({
      plantId: null,
      actor: sessionData.user,
      action: 'platform.setup',
      entityType: 'user',
      entityId: result,
      ip: req.ip,
    });

    res.status(201).json({ accessToken, ...sessionData });
  } catch (err) {
    res.status(500).json({ error: (err as Error).message || 'Setup failed' });
  }
});

// All public registration endpoints are permanently disabled:
// - Only Super Admin creates plants & Plant Admin accounts.
// - Only Plant Admin creates employee accounts via Employee Management.
function rejectPublicRegistration(_req: import('express').Request, res: import('express').Response) {
  res.status(403).json({
    error: 'Public registration is disabled. Please sign in with an authorized account.',
  });
}
authRouter.post('/register-plant', rejectPublicRegistration);
authRouter.post('/register', rejectPublicRegistration);
authRouter.post('/signup', rejectPublicRegistration);

authRouter.post('/login', (req, res) => {
  const parsed = loginSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.issues[0]?.message || 'Please enter a valid email address or mobile number and password.' });
    return;
  }
  const rawIdentifier = String(parsed.data.identifier || parsed.data.email || '').trim();
  const isEmailInput = rawIdentifier.includes('@');
  if (isEmailInput && !isLikelyEmail(rawIdentifier)) {
    res.status(400).json({ error: 'Please enter a valid email address or mobile number.' });
    return;
  }
  const normalizedPhone = !isEmailInput ? normalizePhone(rawIdentifier) : '';
  if (!isEmailInput && normalizedPhone.length < 7) {
    res.status(400).json({ error: 'Please enter a valid email address or mobile number.' });
    return;
  }

  let row: {
    id: string; plant_id: string | null; name: string; email: string; phone: string;
    password_hash: string; role: string; is_active: number;
  } | undefined;

  if (isEmailInput) {
    const email = normalizeEmail(rawIdentifier);
    row = db.prepare(`
      SELECT id, plant_id, name, email, phone, password_hash, role, is_active
      FROM users WHERE LOWER(email) = ?
    `).get(email) as typeof row;
  } else {
    const matched = findUserByPhone(normalizedPhone);
    if (matched) {
      row = db.prepare(`
        SELECT id, plant_id, name, email, phone, password_hash, role, is_active
        FROM users WHERE id = ?
      `).get(matched.id) as typeof row;
    }
  }

  if (!row || !verifyPassword(parsed.data.password, row.password_hash)) {
    logAudit({
      plantId: row?.plant_id || null,
      actor: null,
      action: 'auth.login_failed',
      entityType: 'user',
      entityId: row?.id || undefined,
      details: { identifierType: isEmailInput ? 'email' : 'phone', portal: parsed.data.portal },
      ip: req.ip,
    });
    res.status(401).json({ error: 'Invalid email/mobile number or password.' });
    return;
  }
  if (row.is_active !== 1) {
    res.status(403).json({ error: 'Your account has been deactivated. Contact your administrator.' });
    return;
  }
  if (parsed.data.portal === 'super_admin' && row.role !== 'super_admin') {
    logAudit({
      plantId: row.plant_id,
      actor: null,
      action: 'auth.super_admin_portal_denied',
      entityType: 'user',
      entityId: row.id,
      details: { role: row.role },
      ip: req.ip,
    });
    res.status(403).json({ error: 'This login mode is restricted to Super Admin accounts. Please use standard login.' });
    return;
  }

  const now = new Date().toISOString();
  db.prepare('UPDATE users SET last_login_at = ?, updated_at = ? WHERE id = ?').run(now, now, row.id);

  const sessionData = getUserPayloadWithPlant(row.id);
  if (!sessionData) {
    res.status(401).json({ error: 'Account unavailable.' });
    return;
  }

  const accessToken = signAccessToken({
    sub: sessionData.user.id,
    role: sessionData.user.role,
    plantId: sessionData.user.plantId,
  });
  const { rawToken } = createRefreshSession(row.id, parsed.data.rememberMe, req.headers['user-agent'] || '');
  setRefreshCookie(res, rawToken, parsed.data.rememberMe);

  logAudit({
    plantId: sessionData.user.plantId,
    actor: sessionData.user,
    action: 'auth.login',
    entityType: 'user',
    entityId: row.id,
    ip: req.ip,
  });

  res.json({ accessToken, ...sessionData });
});

authRouter.post('/refresh', (req, res) => {
  if (!verifyCookieCsrf(req)) {
    res.status(403).json({ error: 'Invalid request origin' });
    return;
  }
  const rawToken = parseCookie(req, 'af_refresh');
  if (!rawToken) {
    res.status(401).json({ error: 'No active session' });
    return;
  }
  const tokenHash = hashToken(rawToken);
  const session = db.prepare(`
    SELECT id, user_id, remember_me, expires_at, revoked_at
    FROM sessions WHERE refresh_token_hash = ?
  `).get(tokenHash) as {
    id: string; user_id: string; remember_me: number; expires_at: string; revoked_at: string | null;
  } | undefined;

  if (!session || session.revoked_at || new Date(session.expires_at) < new Date()) {
    clearRefreshCookie(res);
    res.status(401).json({ error: 'Session expired' });
    return;
  }

  const sessionData = getUserPayloadWithPlant(session.user_id);
  if (!sessionData) {
    clearRefreshCookie(res);
    res.status(401).json({ error: 'Account inactive' });
    return;
  }

  // Rotate refresh token
  db.prepare('UPDATE sessions SET revoked_at = ? WHERE id = ?').run(new Date().toISOString(), session.id);
  const next = createRefreshSession(session.user_id, session.remember_me === 1, req.headers['user-agent'] || '');
  setRefreshCookie(res, next.rawToken, session.remember_me === 1);

  const accessToken = signAccessToken({
    sub: sessionData.user.id,
    role: sessionData.user.role,
    plantId: sessionData.user.plantId,
  });

  res.json({ accessToken, ...sessionData });
});

authRouter.post('/logout', (req, res) => {
  const rawToken = parseCookie(req, 'af_refresh');
  if (rawToken) {
    db.prepare('UPDATE sessions SET revoked_at = ? WHERE refresh_token_hash = ?').run(new Date().toISOString(), hashToken(rawToken));
  }
  clearRefreshCookie(res);
  res.json({ ok: true });
});

authRouter.get('/me', authenticate, (req, res) => {
  const data = getUserPayloadWithPlant(req.user!.id);
  if (!data) {
    res.status(401).json({ error: 'Account unavailable' });
    return;
  }
  res.json(data);
});

authRouter.patch('/profile', authenticate, (req, res) => {
  const parsed = z.object({
    name: z.string().trim().min(2).max(100),
    phone: z.string().trim().max(30).optional().default(''),
  }).safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid profile details' });
    return;
  }
  const normPhone = parsed.data.phone ? normalizePhone(parsed.data.phone) : '';
  if (parsed.data.phone && normPhone.length < 7) {
    res.status(400).json({ error: 'Please enter a valid mobile number.' });
    return;
  }
  if (normPhone && findUserByPhone(normPhone, req.user!.id)) {
    res.status(409).json({ error: 'This mobile number is already linked to another account.' });
    return;
  }
  db.prepare('UPDATE users SET name = ?, phone = ?, updated_at = ? WHERE id = ?').run(
    parsed.data.name,
    normPhone,
    new Date().toISOString(),
    req.user!.id
  );
  res.json(getUserPayloadWithPlant(req.user!.id));
});

authRouter.post('/change-password', authenticate, (req, res) => {
  const parsed = z.object({
    currentPassword: z.string().min(1),
    newPassword: z.string().min(8).max(128),
  }).safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'New password must be at least 8 characters' });
    return;
  }
  if (parsed.data.newPassword === parsed.data.currentPassword) {
    res.status(400).json({ error: 'New password must be different from your current password.' });
    return;
  }
  const row = db.prepare('SELECT password_hash FROM users WHERE id = ?').get(req.user!.id) as { password_hash: string } | undefined;
  if (!row || !verifyPassword(parsed.data.currentPassword, row.password_hash)) {
    res.status(400).json({ error: 'Current password is incorrect' });
    return;
  }
  const now = new Date().toISOString();
  db.prepare('UPDATE users SET password_hash = ?, must_change_password = 0, updated_at = ? WHERE id = ?').run(
    hashPassword(parsed.data.newPassword),
    now,
    req.user!.id
  );
  // Revoke other sessions
  db.prepare('UPDATE sessions SET revoked_at = ? WHERE user_id = ?').run(now, req.user!.id);
  const { rawToken } = createRefreshSession(req.user!.id, false, req.headers['user-agent'] || '');
  setRefreshCookie(res, rawToken, false);
  logAudit({ plantId: req.user!.plantId, actor: req.user!, action: 'auth.password_changed', entityType: 'user', entityId: req.user!.id, ip: req.ip });
  res.json({ ok: true, ...getUserPayloadWithPlant(req.user!.id) });
});

// Password reset request (accepts email OR mobile number; creates hashed expiring token and invalidates prior unused tokens)
authRouter.post('/forgot-password', (req, res) => {
  const parsed = z.object({
    identifier: z.string().trim().min(1).max(160).optional(),
    email: z.string().trim().min(1).max(160).optional(),
  }).refine((d) => Boolean((d.identifier || d.email || '').trim()), {
    message: 'Enter a valid email address or mobile number.',
  }).safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Enter a valid email address or mobile number.' });
    return;
  }
  const raw = String(parsed.data.identifier || parsed.data.email || '').trim();
  const isEmailInput = raw.includes('@');
  if (isEmailInput && !isLikelyEmail(raw)) {
    res.status(400).json({ error: 'Enter a valid email address or mobile number.' });
    return;
  }
  const normPhone = !isEmailInput ? normalizePhone(raw) : '';
  if (!isEmailInput && normPhone.length < 7) {
    res.status(400).json({ error: 'Enter a valid email address or mobile number.' });
    return;
  }

  let user: { id: string; plant_id: string | null; name: string; email: string; role: string } | undefined;
  if (isEmailInput) {
    user = db.prepare('SELECT id, plant_id, name, email, role FROM users WHERE LOWER(email) = ? AND is_active = 1').get(normalizeEmail(raw)) as typeof user;
  } else {
    const matched = findUserByPhone(normPhone);
    if (matched && matched.is_active === 1) {
      user = db.prepare('SELECT id, plant_id, name, email, role FROM users WHERE id = ?').get(matched.id) as typeof user;
    }
  }

  // Never reveal whether an email or mobile number exists
  if (user) {
    const now = new Date().toISOString();
    const rawReset = crypto.randomBytes(24).toString('hex');
    const expiresAt = new Date(Date.now() + 60 * 60 * 1000).toISOString();
    withTransaction(() => {
      db.prepare('UPDATE password_resets SET used_at = ? WHERE user_id = ? AND used_at IS NULL').run(now, user!.id);
      db.prepare(`
        INSERT INTO password_resets (id, user_id, token_hash, expires_at, created_at)
        VALUES (?, ?, ?, ?, ?)
      `).run(newId('rst'), user!.id, hashToken(rawReset), expiresAt, now);
    });
    logAudit({
      plantId: user.plant_id,
      actor: null,
      action: 'auth.password_reset_requested',
      entityType: 'user',
      entityId: user.id,
      details: { via: isEmailInput ? 'email' : 'phone' },
      ip: req.ip,
    });
    createNotification({
      plantId: null,
      title: 'Password Reset Requested',
      message: `A password reset was requested for ${user.name} (${user.email}). Issue a reset link or temporary password from Plant Admin Accounts.`,
      type: 'warning',
    });
    if (user.plant_id && user.role !== 'plant_admin') {
      createNotification({
        plantId: user.plant_id,
        title: 'Staff Password Reset Requested',
        message: `${user.name} (${user.email}) requested a password reset. Open Employees to issue a temporary password.`,
        type: 'warning',
      });
    }
  }
  res.json({
    ok: true,
    message: 'If that email address or mobile number belongs to an active account, a reset request has been logged for your administrator (email SMTP is not configured in this environment).',
  });
});

authRouter.post('/reset-password', (req, res) => {
  const parsed = z.object({
    token: z.string().min(12),
    newPassword: z.string().min(8).max(128),
  }).safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Provide a valid reset token and password (minimum 8 characters).' });
    return;
  }
  const tokenHash = hashToken(parsed.data.token.trim());
  const row = db.prepare(`
    SELECT id, user_id, expires_at, used_at FROM password_resets WHERE token_hash = ?
  `).get(tokenHash) as { id: string; user_id: string; expires_at: string; used_at: string | null } | undefined;
  if (!row || row.used_at || new Date(row.expires_at) < new Date()) {
    res.status(400).json({ error: 'Reset token is invalid or has expired.' });
    return;
  }
  const now = new Date().toISOString();
  const targetUser = db.prepare('SELECT plant_id FROM users WHERE id = ?').get(row.user_id) as { plant_id: string | null } | undefined;
  withTransaction(() => {
    db.prepare('UPDATE users SET password_hash = ?, must_change_password = 0, updated_at = ? WHERE id = ?').run(hashPassword(parsed.data.newPassword), now, row.user_id);
    db.prepare('UPDATE password_resets SET used_at = ? WHERE user_id = ? AND used_at IS NULL').run(now, row.user_id);
    db.prepare('UPDATE sessions SET revoked_at = ? WHERE user_id = ?').run(now, row.user_id);
  });
  logAudit({
    plantId: targetUser?.plant_id || null,
    actor: null,
    action: 'auth.password_reset_completed',
    entityType: 'user',
    entityId: row.user_id,
    ip: req.ip,
  });
  res.json({ ok: true, message: 'Password updated successfully. You can now sign in.' });
});

// Helper used by Super Admin and Plant Admin to generate secure password setup/reset links (never exposing plaintext passwords)
export function createPasswordResetToken(userId: string, actorId: string): { token: string; expiresAt: string } {
  const raw = crypto.randomBytes(20).toString('hex');
  const now = new Date().toISOString();
  const expiresAt = new Date(Date.now() + 24 * 60 * 60 * 1000).toISOString();
  withTransaction(() => {
    db.prepare('UPDATE password_resets SET used_at = ? WHERE user_id = ? AND used_at IS NULL').run(now, userId);
    db.prepare(`
      INSERT INTO password_resets (id, user_id, token_hash, expires_at, created_by, created_at)
      VALUES (?, ?, ?, ?, ?, ?)
    `).run(newId('rst'), userId, hashToken(raw), expiresAt, actorId, now);
  });
  return { token: raw, expiresAt };
}

export function bootstrapSuperAdminFromEnv(): void {
  const email = normalizeEmail(process.env.SUPER_ADMIN_EMAIL);
  const password = String(process.env.SUPER_ADMIN_PASSWORD || '');
  const name = String(process.env.SUPER_ADMIN_NAME || 'Super Admin').trim();
  const phone = normalizePhone(process.env.SUPER_ADMIN_PHONE || '');
  if (!email || !isLikelyEmail(email) || password.length < 8) return;
  const existing = db.prepare(`SELECT COUNT(*) as c FROM users WHERE role = 'super_admin'`).get() as { c: number };
  if (existing.c > 0) return;
  const now = new Date().toISOString();
  db.prepare(`
    INSERT INTO users (id, plant_id, name, email, phone, password_hash, role, permissions_json, is_active, must_change_password, created_at, updated_at)
    VALUES (?, NULL, ?, ?, ?, ?, 'super_admin', ?, 1, 0, ?, ?)
  `).run(newId('usr'), name, email, phone, hashPassword(password), JSON.stringify(DEFAULT_ROLE_PERMISSIONS.super_admin), now, now);
}

export function getToday(): string {
  return todayISO();
}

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
import { calculateSubscription, createNotification, logAudit, todayISO } from '../utils.ts';

export const authRouter = Router();

const setupSchema = z.object({
  name: z.string().trim().min(2).max(100),
  email: z.string().trim().email().max(160),
  password: z.string().min(8).max(128),
  platformName: z.string().trim().min(2).max(80).optional(),
});

const registerPlantSchema = z.object({
  plantName: z.string().trim().min(2).max(120),
  ownerName: z.string().trim().min(2).max(100),
  email: z.string().trim().email().max(160),
  phone: z.string().trim().min(6).max(30),
  city: z.string().trim().min(2).max(80),
  address: z.string().trim().max(240).optional().default(''),
  password: z.string().min(8).max(128),
  planCode: z.enum(['BASIC', 'PROFESSIONAL', 'ENTERPRISE']).optional().default('PROFESSIONAL'),
});

const loginSchema = z.object({
  email: z.string().trim().email(),
  password: z.string().min(1),
  rememberMe: z.boolean().optional().default(false),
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
  const count = db.prepare(`SELECT COUNT(*) as c FROM users WHERE role = 'super_admin'`).get() as { c: number };
  const settings = db.prepare(`SELECT platform_name, currency, default_trial_days FROM platform_settings WHERE id = 1`).get() as {
    platform_name: string; currency: string; default_trial_days: number;
  } | undefined;
  const plans = db.prepare(`
    SELECT id, code, name, description, monthly_price, yearly_price, yearly_discount_pct, trial_days, features_json
    FROM plans WHERE is_active = 1 ORDER BY monthly_price ASC
  `).all() as Array<Record<string, unknown>>;

  res.json({
    needsSetup: count.c === 0,
    platformName: settings?.platform_name || 'AquaFlow SaaS',
    currency: settings?.currency || 'PKR',
    trialDays: settings?.default_trial_days || 7,
    plans: plans.map((p) => ({
      ...p,
      features: (() => {
        try { return JSON.parse(String(p.features_json || '[]')); } catch { return []; }
      })(),
    })),
  });
});

// One-time Super Admin initial claim (permanently locks once a super_admin exists)
authRouter.post('/setup', (req, res) => {
  const parsed = setupSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid setup input' });
    return;
  }
  const { name, email, password, platformName } = parsed.data;
  const normalizedEmail = email.toLowerCase();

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

// Self-service Plant registration with 7-day free trial
authRouter.post('/register-plant', (req, res) => {
  const parsed = registerPlantSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid registration data' });
    return;
  }
  const data = parsed.data;
  const email = data.email.toLowerCase();

  const existingEmail = db.prepare('SELECT id FROM users WHERE email = ?').get(email);
  if (existingEmail) {
    res.status(409).json({ error: 'An account with this email already exists.' });
    return;
  }

  const plan = db.prepare('SELECT * FROM plans WHERE code = ? AND is_active = 1').get(data.planCode) as {
    id: string; code: string; name: string; monthly_price: number; yearly_price: number; trial_days: number;
  } | undefined;
  if (!plan) {
    res.status(400).json({ error: 'Selected plan is unavailable' });
    return;
  }

  const settings = db.prepare('SELECT default_trial_days, default_grace_days FROM platform_settings WHERE id = 1').get() as {
    default_trial_days: number; default_grace_days: number;
  } | undefined;

  const trialDays = settings?.default_trial_days || plan.trial_days || 7;
  const graceDays = settings?.default_grace_days || 3;

  try {
    const ids = withTransaction(() => {
      const now = new Date().toISOString();
      const plantId = newId('plt');
      const userId = newId('usr');
      const subId = newId('sub');

      db.prepare(`
        INSERT INTO plants (id, name, owner_name, admin_email, phone, address, city, status, water_price, bottle_price, delivery_charge, created_at, updated_at)
        VALUES (?, ?, ?, ?, ?, ?, ?, 'active', 50, 1000, 0, ?, ?)
      `).run(plantId, data.plantName, data.ownerName, email, data.phone, data.address || '', data.city, now, now);

      db.prepare(`
        INSERT INTO inventory (plant_id, opening_stock, new_bottle_stock, sold_bottles, filled_bottles, empty_plant_bottles, damaged_bottles, missing_bottles, updated_at)
        VALUES (?, 0, 0, 0, 0, 0, 0, 0, ?)
      `).run(plantId, now);

      db.prepare(`
        INSERT INTO users (id, plant_id, name, email, phone, password_hash, role, permissions_json, is_active, created_at, updated_at)
        VALUES (?, ?, ?, ?, ?, ?, 'plant_admin', ?, 1, ?, ?)
      `).run(userId, plantId, data.ownerName, email, data.phone, hashPassword(data.password), JSON.stringify(DEFAULT_ROLE_PERMISSIONS.plant_admin), now, now);

      const calc = calculateSubscription({
        monthlyPrice: plan.monthly_price,
        yearlyPrice: plan.yearly_price,
        billingCycle: 'monthly',
        isTrial: true,
        trialDays,
      });

      db.prepare(`
        INSERT INTO subscriptions (id, plant_id, plan_id, billing_cycle, status, start_date, end_date, next_renewal_date, grace_days, original_price, discount_type, discount_value, discount_amount, final_amount, notes, created_at, updated_at)
        VALUES (?, ?, ?, 'monthly', 'trial', ?, ?, ?, ?, 0, 'none', 0, 0, 0, '7-day free trial upon registration', ?, ?)
      `).run(subId, plantId, plan.id, calc.startDate, calc.endDate, calc.nextRenewalDate, graceDays, now, now);

      db.prepare(`
        INSERT INTO subscription_history (id, plant_id, subscription_id, action, previous_plan, new_plan, previous_end_date, new_end_date, previous_status, new_status, amount, discount_amount, notes, actor_id, actor_name, created_at)
        VALUES (?, ?, ?, 'trial_started', NULL, ?, NULL, ?, NULL, 'trial', 0, 0, 'Self-service registration trial', ?, ?, ?)
      `).run(newId('sh'), plantId, subId, plan.name, calc.endDate, userId, data.ownerName, now);

      createNotification({
        plantId: null,
        title: 'New Water Plant Registered',
        message: `${data.plantName} (${data.city}) registered on a ${trialDays}-day ${plan.name} trial.`,
        type: 'info',
      });

      createNotification({
        plantId,
        title: 'Welcome to AquaFlow',
        message: `Your ${trialDays}-day free trial on the ${plan.name} plan is active until ${calc.endDate}. Configure your water/bottle pricing in Settings.`,
        type: 'success',
      });

      return { plantId, userId };
    });

    const sessionData = getUserPayloadWithPlant(ids.userId)!;
    const accessToken = signAccessToken({ sub: ids.userId, role: 'plant_admin', plantId: ids.plantId });
    const { rawToken } = createRefreshSession(ids.userId, true, req.headers['user-agent'] || '');
    setRefreshCookie(res, rawToken, true);

    logAudit({
      plantId: ids.plantId,
      actor: sessionData.user,
      action: 'plant.self_register',
      entityType: 'plant',
      entityId: ids.plantId,
      ip: req.ip,
    });

    res.status(201).json({ accessToken, ...sessionData });
  } catch (err) {
    res.status(500).json({ error: (err as Error).message || 'Registration failed' });
  }
});

authRouter.post('/login', (req, res) => {
  const parsed = loginSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Please enter a valid email and password.' });
    return;
  }
  const email = parsed.data.email.toLowerCase();
  const row = db.prepare(`
    SELECT id, plant_id, name, email, password_hash, role, is_active
    FROM users WHERE email = ?
  `).get(email) as {
    id: string; plant_id: string | null; name: string; email: string;
    password_hash: string; role: string; is_active: number;
  } | undefined;

  if (!row || !verifyPassword(parsed.data.password, row.password_hash)) {
    res.status(401).json({ error: 'Invalid email or password.' });
    return;
  }
  if (row.is_active !== 1) {
    res.status(403).json({ error: 'Your account has been deactivated. Contact your administrator.' });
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
  db.prepare('UPDATE users SET name = ?, phone = ?, updated_at = ? WHERE id = ?').run(
    parsed.data.name,
    parsed.data.phone,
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
  const row = db.prepare('SELECT password_hash FROM users WHERE id = ?').get(req.user!.id) as { password_hash: string } | undefined;
  if (!row || !verifyPassword(parsed.data.currentPassword, row.password_hash)) {
    res.status(400).json({ error: 'Current password is incorrect' });
    return;
  }
  const now = new Date().toISOString();
  db.prepare('UPDATE users SET password_hash = ?, updated_at = ? WHERE id = ?').run(hashPassword(parsed.data.newPassword), now, req.user!.id);
  // Revoke other sessions
  db.prepare('UPDATE sessions SET revoked_at = ? WHERE user_id = ?').run(now, req.user!.id);
  const { rawToken } = createRefreshSession(req.user!.id, false, req.headers['user-agent'] || '');
  setRefreshCookie(res, rawToken, false);
  logAudit({ plantId: req.user!.plantId, actor: req.user!, action: 'auth.password_changed', entityType: 'user', entityId: req.user!.id, ip: req.ip });
  res.json({ ok: true });
});

// Password reset request (creates real hashed one-time reset token; requires administrator delivery when email SMTP is not configured)
authRouter.post('/forgot-password', (req, res) => {
  const parsed = z.object({ email: z.string().trim().email() }).safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Enter a valid email address.' });
    return;
  }
  const user = db.prepare('SELECT id, plant_id, name FROM users WHERE email = ? AND is_active = 1').get(parsed.data.email.toLowerCase()) as {
    id: string; plant_id: string | null; name: string;
  } | undefined;
  // Never reveal whether an email exists
  if (user) {
    const rawReset = crypto.randomBytes(24).toString('hex');
    const expiresAt = new Date(Date.now() + 60 * 60 * 1000).toISOString();
    db.prepare(`
      INSERT INTO password_resets (id, user_id, token_hash, expires_at, created_at)
      VALUES (?, ?, ?, ?, ?)
    `).run(newId('rst'), user.id, hashToken(rawReset), expiresAt, new Date().toISOString());
    createNotification({
      plantId: null,
      title: 'Password Reset Requested',
      message: `A password reset was requested for ${user.name} (${parsed.data.email.toLowerCase()}). Use Plant Admin Accounts to generate a reset link.`,
      type: 'warning',
    });
  }
  res.json({
    ok: true,
    message: 'If that email belongs to an active account, a reset request has been logged for your administrator (email SMTP is not configured in this environment).',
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
  withTransaction(() => {
    db.prepare('UPDATE users SET password_hash = ?, updated_at = ? WHERE id = ?').run(hashPassword(parsed.data.newPassword), now, row.user_id);
    db.prepare('UPDATE password_resets SET used_at = ? WHERE id = ?').run(now, row.id);
    db.prepare('UPDATE sessions SET revoked_at = ? WHERE user_id = ?').run(now, row.user_id);
  });
  res.json({ ok: true, message: 'Password updated successfully. You can now sign in.' });
});

// Helper used by Super Admin and Plant Admin to generate secure password setup/reset links (never exposing plaintext passwords)
export function createPasswordResetToken(userId: string, actorId: string): { token: string; expiresAt: string } {
  const raw = crypto.randomBytes(20).toString('hex');
  const expiresAt = new Date(Date.now() + 24 * 60 * 60 * 1000).toISOString();
  db.prepare(`
    INSERT INTO password_resets (id, user_id, token_hash, expires_at, created_by, created_at)
    VALUES (?, ?, ?, ?, ?, ?)
  `).run(newId('rst'), userId, hashToken(raw), expiresAt, actorId, new Date().toISOString());
  return { token: raw, expiresAt };
}

export function getToday(): string {
  return todayISO();
}

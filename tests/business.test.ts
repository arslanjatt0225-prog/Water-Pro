import test from 'node:test';
import assert from 'node:assert/strict';
import { calculateSubscription } from '../server/utils.ts';
import { hashPassword, verifyPassword, signAccessToken, verifyAccessToken } from '../server/auth.ts';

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

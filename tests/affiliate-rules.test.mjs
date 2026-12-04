import assert from 'node:assert/strict';
import test from 'node:test';
import {
	DEFAULT_COMMISSION_PERCENT,
	commissionKoboFor,
	isValidPaymentId,
	normalizeCommissionPercent,
	nairaToKobo
} from '../src/lib/affiliate-rules.ts';

test('the affiliate program pays 25% of subscription payments, by default', () => {
	assert.equal(DEFAULT_COMMISSION_PERCENT, 25);
	assert.equal(normalizeCommissionPercent('25'), 25);
});

test('a full ₦5,000 / 14-day pass credits the sponsor exactly 1,250 naira', () => {
	assert.equal(commissionKoboFor(500_000, 25), 125_000);
	assert.equal(commissionKoboFor(nairaToKobo(5000), 25), 125_000);
});

test('every renewal pays again — two passes credit twice the single amount', () => {
	const one = commissionKoboFor(nairaToKobo(5000), 25);
	assert.equal(one * 2, commissionKoboFor(nairaToKobo(10_000), 25));
});

test('commission math stays in integer kobo (no float rounding)', () => {
	assert.equal(Number.isInteger(commissionKoboFor(123_456, 25)), true);
	assert.equal(commissionKoboFor(337, 25), 84); // 84.25 → round-half-up
	assert.equal(commissionKoboFor(0, 25), 0);
	assert.equal(commissionKoboFor(-5_000, 25), 0);
});

test('out-of-range percents clamp to the supported band', () => {
	assert.equal(normalizeCommissionPercent(0), 25);
	assert.equal(normalizeCommissionPercent(999), 50);
	assert.equal(normalizeCommissionPercent('nonsense'), 25);
});

test('payment ids are validated for the idempotency key', () => {
	assert.equal(isValidPaymentId('LP-SUB-2026-000123'), true);
	assert.equal(isValidPaymentId('short'), false);
	assert.equal(isValidPaymentId('bad id with spaces'), false);
	assert.equal(isValidPaymentId(null), false);
});

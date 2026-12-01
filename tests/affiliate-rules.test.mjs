import assert from 'node:assert/strict';
import test from 'node:test';
import {
	commissionKoboFor,
	isValidPaymentId,
	nairaToKobo,
	normalizeCommissionPercent
} from '../src/lib/affiliate-rules.ts';

test('25% lifetime commission is exact integer kobo', () => {
	assert.equal(commissionKoboFor(500_000, 25), 125_000);
	assert.equal(commissionKoboFor(1_000, 25), 250);
	assert.equal(commissionKoboFor(333, 25), 83);
	assert.equal(commissionKoboFor(0, 25), 0);
});

test('commission percent is clamped to a safe business range', () => {
	assert.equal(normalizeCommissionPercent(25), 25);
	assert.equal(normalizeCommissionPercent(0), 25);
	assert.equal(normalizeCommissionPercent(-5), 25);
	assert.equal(normalizeCommissionPercent(50), 50);
	assert.equal(normalizeCommissionPercent(99), 50);
});

test('naira converts to kobo without floating-point drift', () => {
	assert.equal(nairaToKobo(5000), 500_000);
	assert.equal(nairaToKobo('5000.25'), 500_025);
	assert.equal(nairaToKobo(0.1), 10);
	assert.equal(nairaToKobo('not-money'), 0);
});

test('payment ids are replay-safe shapes', () => {
	assert.equal(isValidPaymentId('pay_ewin_2026_0001'), true);
	assert.equal(isValidPaymentId('abc'), false);
	assert.equal(isValidPaymentId('pay id with spaces'), false);
	assert.equal(isValidPaymentId(undefined), false);
});

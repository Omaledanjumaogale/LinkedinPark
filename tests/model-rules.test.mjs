import assert from 'node:assert/strict';
import test from 'node:test';
import { selectTestModel, circuitStateAfter, CIRCUIT_THRESHOLD } from '../src/lib/model-rules.ts';

const base = (id, overrides = {}) => ({
	id,
	status: 'active',
	pinned: false,
	costPer1kKobo: 40,
	capabilities: ['text', 'reasoning'],
	health: { consecutiveFailures: 0, circuitOpenUntil: 0 },
	...overrides
});

test('selection prefers a pinned model over an unpinned healthy one', () => {
	const result = selectTestModel(
		[base('a'), base('b', { pinned: true })],
		{}
	);
	assert.equal(result.chosen, 'b');
	assert.ok(result.ranked[0].score > result.ranked[1].score);
});

test('admin-disabled and capability-mismatched models are skipped, not ranked', () => {
	const result = selectTestModel(
		[
			base('disabled-one', { status: 'disabled' }),
			base('vision-only', { capabilities: ['vision'] }),
			base('text-ok')
		],
		{}
	);
	assert.equal(result.chosen, 'text-ok');
	assert.deepEqual(result.skipped.map((s) => s.reason).sort(), ['admin-disabled', 'capability-mismatch']);
});

test('reliability dominates: a proven model outranks a cheaper unproven one', () => {
	const usage = {
		proven: { calls: 100, failures: 2, latencyTotalMs: 240_000 },
		fresh: { calls: 0, failures: 0, latencyTotalMs: 0 }
	};
	const result = selectTestModel([base('proven', { costPer1kKobo: 90 }), base('fresh', { costPer1kKobo: 10 })], usage);
	assert.equal(result.chosen, 'proven');
});

test('an open circuit stops selection even when pinned', () => {
	const result = selectTestModel(
		[base('breaker', { pinned: true, health: { consecutiveFailures: 3, circuitOpenUntil: Date.now() + 60_000 } }), base('fallback')],
		{}
	);
	assert.equal(result.chosen, 'fallback');
	assert.ok(result.skipped.some((s) => s.id === 'breaker' && s.reason === 'circuit-open'));
});

test('the circuit opens after the configured threshold of consecutive failures and resets on success', () => {
	let state = { consecutiveFailures: 0, circuitOpenUntil: 0 };
	for (let i = 0; i < CIRCUIT_THRESHOLD; i += 1) state = circuitStateAfter(state.consecutiveFailures, false);
	assert.equal(state.consecutiveFailures, CIRCUIT_THRESHOLD);
	assert.ok(state.circuitOpenUntil > Date.now());
	const reset = circuitStateAfter(state.consecutiveFailures, true);
	assert.equal(reset.consecutiveFailures, 0);
	assert.equal(reset.circuitOpenUntil, 0);
});

import assert from 'node:assert/strict';
import test from 'node:test';
import {
	LINKEDIN_DAILY_LIMIT,
	LINKEDIN_WINDOW_MS,
	countInQuotaWindow,
	inQuotaWindow,
	nextQuotaResetAt,
	permalinkFor
} from '../src/lib/linkedin-rules.ts';

const NOW = Date.UTC(2026, 10, 22, 12, 0, 0);
const HOUR = 60 * 60 * 1000;

test('permalink is built from a real post URN', () => {
	const urn = 'urn:li:share:7391234567890123456';
	assert.equal(permalinkFor(urn), `https://www.linkedin.com/feed/update/${urn}/`);
	assert.equal(permalinkFor(null), null);
	assert.equal(permalinkFor(''), null);
	assert.equal(permalinkFor('not-a-urn'), null);
});

test('quota counts only publications strictly inside the rolling 24h window', () => {
	assert.equal(inQuotaWindow(NOW - 1, NOW), true);
	assert.equal(inQuotaWindow(NOW - LINKEDIN_WINDOW_MS + 1, NOW), true);
	assert.equal(inQuotaWindow(NOW - LINKEDIN_WINDOW_MS, NOW), false);
	assert.equal(inQuotaWindow(NOW + 1, NOW), false);
	assert.equal(countInQuotaWindow([NOW - HOUR, NOW - 25 * HOUR, NOW - 2 * HOUR], NOW), 2);
});

test('the fourth post in a window is blocked', () => {
	const published = [NOW - 3 * HOUR, NOW - 2 * HOUR, NOW - HOUR];
	assert.equal(countInQuotaWindow(published, NOW), LINKEDIN_DAILY_LIMIT);
	assert.equal(nextQuotaResetAt(published, NOW), published[0] + LINKEDIN_WINDOW_MS);
	assert.equal(nextQuotaResetAt(published.slice(0, 2), NOW), null);
});

test('a blocked window reopens when the oldest post expires', () => {
	const oldest = NOW - LINKEDIN_WINDOW_MS + 1;
	const published = [oldest, NOW - 2 * HOUR, NOW - HOUR];
	const reset = nextQuotaResetAt(published, NOW);
	assert.equal(reset, oldest + LINKEDIN_WINDOW_MS);
	assert.equal(countInQuotaWindow(published, reset), 2);
});

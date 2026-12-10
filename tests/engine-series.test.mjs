import assert from 'node:assert/strict';
import test from 'node:test';
import { weeklySeries } from '../src/lib/engine.ts';

function post(overrides = {}) {
	return {
		id: 'p1',
		status: 'Published',
		publishedAt: new Date().toISOString(),
		scheduledAt: null,
		stats: { impressions: 1000, reactions: 40, comments: 10, reposts: 5, leads: 3 },
		...overrides
	};
}

test('weeklySeries returns one bucket per week, current week last', () => {
	const series = weeklySeries([post()], 52);
	assert.equal(series.length, 52);
	const last = series[series.length - 1];
	assert.equal(last.impressions, 1000);
	assert.equal(last.engagement, 55);
	assert.equal(last.leads, 3);
	assert.equal(series.slice(0, -1).reduce((sum, point) => sum + point.impressions, 0), 0);
});

test('weeklySeries ignores drafts, future and out-of-window posts', () => {
	const old = new Date(Date.now() - 400 * 86_400_000).toISOString();
	const series = weeklySeries(
		[
			post({ id: 'draft', status: 'Draft' }),
			post({ id: 'future', publishedAt: new Date(Date.now() + 86_400_000).toISOString() }),
			post({ id: 'old', publishedAt: old })
		],
		12
	);
	assert.equal(series.reduce((sum, point) => sum + point.impressions, 0), 0);
});

test('weeklySeries falls back to scheduledAt when publishedAt is missing', () => {
	const series = weeklySeries([post({ publishedAt: null, scheduledAt: new Date().toISOString() })], 4);
	assert.equal(series[series.length - 1].impressions, 1000);
});

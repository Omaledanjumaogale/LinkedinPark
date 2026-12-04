/**
 * Pure routing rules for the model registry (§28) — dependency-free so tests
 * run directly under `node --test`.
 */

export const ROUTING_POLICY_VERSION = 'routing-v1';
export const CIRCUIT_THRESHOLD = 3;
export const CIRCUIT_COOLDOWN_MS = 5 * 60_000;

export type TestModel = {
	id: string;
	status: 'active' | 'disabled' | 'degraded';
	pinned: boolean;
	costPer1kKobo: number;
	capabilities: string[];
	health: { consecutiveFailures: number; circuitOpenUntil: number };
};

export type TestUsage = Record<string, { calls: number; failures: number; latencyTotalMs: number }>;

export function selectTestModel(models: TestModel[], usage: TestUsage, required: string[] = ['text']) {
	const now = Date.now();
	const ranked: { id: string; score: number; reason: string }[] = [];
	const skipped: { id: string; reason: string }[] = [];

	for (const model of models) {
		if (model.status === 'disabled') {
			skipped.push({ id: model.id, reason: 'admin-disabled' });
			continue;
		}
		if (!required.every((cap) => model.capabilities.includes(cap))) {
			skipped.push({ id: model.id, reason: 'capability-mismatch' });
			continue;
		}
		if (model.health.circuitOpenUntil > now) {
			skipped.push({ id: model.id, reason: 'circuit-open' });
			continue;
		}
		const stats = usage[model.id];
		const calls = stats?.calls ?? 0;
		const failures = stats?.failures ?? 0;
		const successRate = calls === 0 ? 0.9 : (calls - failures) / calls;
		const avgLatency = stats && calls > 0 ? stats.latencyTotalMs / calls : 1_800;
		const score = successRate * 1000 - avgLatency / 1000 + 6 - model.costPer1kKobo / 1000 + (model.pinned ? 5 : 0);
		ranked.push({ id: model.id, score, reason: `success ${(successRate * 100).toFixed(0)}%` });
	}

	ranked.sort((a, b) => b.score - a.score);
	return { chosen: ranked[0]?.id ?? null, ranked, skipped };
}

export function circuitStateAfter(
	consecutiveFailures: number,
	ok: boolean
): { consecutiveFailures: number; circuitOpenUntil: number } {
	const failures = ok ? 0 : consecutiveFailures + 1;
	return { consecutiveFailures: failures, circuitOpenUntil: failures >= CIRCUIT_THRESHOLD ? Date.now() + CIRCUIT_COOLDOWN_MS : 0 };
}

import { serverEnv } from '$lib/server/env';
import { getJson, putJson } from '$lib/server/r2';
import { callConvexAction } from '$lib/server/convex';
type Platform = import('@sveltejs/kit').RequestEvent['platform'];

/**
 * Central model registry, intelligent routing and capacity management
 * (Master Prompt v2 §28).
 *
 * - The registry is the single source of truth for model records: status,
 *   capability, routing priority, health and usage. It lives in R2 under
 *   `models/` and is seeded from the deployment's provider configuration.
 * - Selection resolves capability + constraints first, then scores eligible
 *   models (reliability > latency > cost) with admin pinning honoured. Every
 *   selection emits a traceable decision record — no secrets, no prompt data.
 * - Fallback walks the eligible chain with bounded retries; a circuit breaker
 *   stops repeated selection of an unavailable provider.
 * - Provider credentials are never stored in the registry — records reference
 *   the deployment secret names only.
 */

export const ROUTING_POLICY_VERSION = 'routing-v1';

export type ModelProvider = 'agnes-convex' | 'agnes-direct';

export type ModelStatus = 'active' | 'disabled' | 'degraded';

export type ModelCapability = 'text' | 'reasoning' | 'vision';

export type ModelRecord = {
	id: string;
	provider: ModelProvider;
	label: string;
	/** Exact API model name sent to the provider. */
	apiModel: string;
	capabilities: ModelCapability[];
	status: ModelStatus;
	contextWindow: number;
	/** Integer kobo per 1,000 tokens, used for cost-aware ranking. */
	costPer1kKobo: number;
	/** Admin pinning: pinned models sort first within their task class. */
	pinned: boolean;
	/** Server-side credential reference — never a raw key. */
	credentialRef: string;
	health: {
		lastLatencyMs: number | null;
		lastCheckAt: number | null;
		consecutiveFailures: number;
		/** Circuit opens after repeated failures; opened until this epoch ms. */
		circuitOpenUntil: number;
	};
	updatedAt: number;
};

export type ModelUsage = {
	calls: number;
	failures: number;
	latencyTotalMs: number;
	lastUsedAt: number;
};

export type UsageMap = Record<string, ModelUsage>;

export type RoutingDecision = {
	policyVersion: string;
	taskClass: string;
	chosen: string | null;
	/** Safe ranking metadata: model id, score reason, cost estimate (kobo). */
	ranked: { id: string; score: number; reason: string; costEstimateKobo: number }[];
	skipped: { id: string; reason: string }[];
};

const REGISTRY_KEY = 'models/registry.json';
const USAGE_KEY = 'models/usage.json';

const CIRCUIT_THRESHOLD = 3;
const CIRCUIT_COOLDOWN_MS = 5 * 60_000;
const REGISTRY_TTL_MS = 30_000;

let cache: { value: ModelRecord[]; at: number } | null = null;

function seedRegistry(): ModelRecord[] {
	const now = Date.now();
	const records: ModelRecord[] = [];
	if (serverEnv.convexUrl) {
		records.push({
			id: 'agnes-convex',
			provider: 'agnes-convex',
			label: 'AGNES via Convex (server-side keys)',
			apiModel: serverEnv.agnesModel,
			capabilities: ['text', 'reasoning'],
			status: 'active',
			contextWindow: 128_000,
			costPer1kKobo: 40,
			pinned: true,
			credentialRef: 'CONVEX deployment env (AGNES_API_KEY)',
			health: { lastLatencyMs: null, lastCheckAt: null, consecutiveFailures: 0, circuitOpenUntil: 0 },
			updatedAt: now
		});
	}
	if (serverEnv.agnesKey) {
		records.push({
			id: 'agnes-direct',
			provider: 'agnes-direct',
			label: `AGNES ${serverEnv.agnesModel} (direct)`,
			apiModel: serverEnv.agnesModel,
			capabilities: ['text', 'reasoning'],
			status: 'active',
			contextWindow: 128_000,
			costPer1kKobo: 45,
			pinned: false,
			credentialRef: 'PAGES secret AGNES_API_KEY',
			health: { lastLatencyMs: null, lastCheckAt: null, consecutiveFailures: 0, circuitOpenUntil: 0 },
			updatedAt: now
		});
	}
	return records;
}

export async function loadRegistry(platform: Platform | undefined): Promise<ModelRecord[]> {
	if (cache && Date.now() - cache.at < REGISTRY_TTL_MS) return cache.value;
	const stored = platform ? await getJson<ModelRecord[]>(platform, REGISTRY_KEY) : null;
	// Merge env-added providers into a stored registry so new deployments are
	// picked up without losing admin state (pins, disables, health).
	const seeded = seedRegistry();
	let merged = seeded;
	if (stored && Array.isArray(stored) && stored.length > 0) {
		merged = seeded.map((seed) => {
			const existing = stored.find((m) => m.id === seed.id);
			return existing ? { ...seed, ...existing, apiModel: seed.apiModel } : seed;
		});
	}
	cache = { value: merged, at: Date.now() };
	return merged;
}

export async function saveRegistry(platform: Platform, records: ModelRecord[]): Promise<void> {
	await putJson(platform, REGISTRY_KEY, records);
	cache = { value: records, at: Date.now() };
}

export async function loadUsage(platform: Platform | undefined): Promise<UsageMap> {
	return (platform ? await getJson<UsageMap>(platform, USAGE_KEY) : null) ?? {};
}

async function saveUsage(platform: Platform, usage: UsageMap): Promise<void> {
	await putJson(platform, USAGE_KEY, usage);
}

function isCircuitOpen(record: ModelRecord, now = Date.now()): boolean {
	return record.health.circuitOpenUntil > now;
}

/** §28.2 — capability + constraint filtering, then weighted scoring. */
export function selectModel(
	records: ModelRecord[],
	usage: UsageMap,
	taskClass: string,
	required: ModelCapability[] = ['text']
): RoutingDecision {
	const now = Date.now();
	const ranked: RoutingDecision['ranked'] = [];
	const skipped: RoutingDecision['skipped'] = [];

	for (const record of records) {
		if (record.status === 'disabled') {
			skipped.push({ id: record.id, reason: 'admin-disabled' });
			continue;
		}
		if (!required.every((cap) => record.capabilities.includes(cap))) {
			skipped.push({ id: record.id, reason: 'capability-mismatch' });
			continue;
		}
		if (isCircuitOpen(record, now)) {
			skipped.push({ id: record.id, reason: 'circuit-open' });
			continue;
		}
		const stats = usage[record.id];
		const calls = stats?.calls ?? 0;
		const failures = stats?.failures ?? 0;
		const successRate = calls === 0 ? 0.9 : (calls - failures) / calls;
		const avgLatency = stats && calls > 0 ? stats.latencyTotalMs / calls : 1_800;
		// Cost estimate for a typical generation (~1.4k tokens).
		const costEstimateKobo = Math.round((record.costPer1kKobo * 1.4) / 1000) * 1000;
		// Weighted policy: reliability dominates, then latency, then cost.
		// Admin pinning adds a decisive bonus so a deliberately chosen model
		// wins unless it is ineligible.
		const score =
			successRate * 1000 -
			avgLatency / 1000 +
			(6_000 - costEstimateKobo) / 1_000 +
			(record.pinned ? 5_000 : 0);
		const reason = [
			record.pinned ? 'admin-pinned' : null,
			`success ${(successRate * 100).toFixed(0)}%`,
			`~${Math.round(avgLatency)}ms`,
			`~₦${(costEstimateKobo / 100).toFixed(2)}`
		]
			.filter(Boolean)
			.join(' · ');
		ranked.push({ id: record.id, score, reason, costEstimateKobo });
	}

	ranked.sort((a, b) => b.score - a.score);
	return {
		policyVersion: ROUTING_POLICY_VERSION,
		taskClass,
		chosen: ranked[0]?.id ?? null,
		ranked,
		skipped
	};
}

/** §28.3 — bounded retries with circuit-breaker health updates. */
export async function recordOutcome(
	platform: Platform,
	modelId: string,
	outcome: { ok: boolean; latencyMs: number }
): Promise<void> {
	const records = await loadRegistry(platform);
	const record = records.find((m) => m.id === modelId);
	if (record) {
		record.health.lastLatencyMs = outcome.latencyMs;
		record.health.lastCheckAt = Date.now();
		if (outcome.ok) {
			record.health.consecutiveFailures = 0;
			record.health.circuitOpenUntil = 0;
		} else {
			record.health.consecutiveFailures += 1;
			if (record.health.consecutiveFailures >= CIRCUIT_THRESHOLD) {
				record.health.circuitOpenUntil = Date.now() + CIRCUIT_COOLDOWN_MS;
			}
		}
		record.updatedAt = Date.now();
		await saveRegistry(platform, records);
	}
	const usage = await loadUsage(platform);
	const stats = usage[modelId] ?? { calls: 0, failures: 0, latencyTotalMs: 0, lastUsedAt: 0 };
	stats.calls += 1;
	if (!outcome.ok) stats.failures += 1;
	stats.latencyTotalMs += Math.round(outcome.latencyMs);
	stats.lastUsedAt = Date.now();
	usage[modelId] = stats;
	await saveUsage(platform, usage);
}

async function callModel(
	record: ModelRecord,
	system: string,
	user: string
): Promise<{ ok: boolean; content?: string; model?: string; error?: string }> {
	if (record.provider === 'agnes-convex') {
		const viaConvex = await callConvexAction('/api/ai/generate', { system, user });
		if (viaConvex.ok) {
			const data = viaConvex.data as { content?: string; model?: string };
			if (data?.content) return { ok: true, content: data.content, model: data.model ?? record.apiModel };
		}
		return { ok: false, error: `convex action failed (${viaConvex.status})` };
	}
	// agnes-direct — the credential lives only in the runtime secret.
	if (!serverEnv.agnesKey) return { ok: false, error: 'credential missing' };
	try {
		const response = await fetch(`${serverEnv.agnesBase}/chat/completions`, {
			method: 'POST',
			headers: { 'content-type': 'application/json', authorization: `Bearer ${serverEnv.agnesKey}` },
			body: JSON.stringify({
				model: record.apiModel,
				max_tokens: 1400,
				temperature: 0.75,
				messages: [
					{ role: 'system', content: system },
					{ role: 'user', content: user }
				]
			})
		});
		if (response.ok) {
			const data = (await response.json()) as { choices?: { message?: { content?: string } }[]; model?: string };
			const content = data.choices?.[0]?.message?.content;
			if (content) return { ok: true, content, model: data.model ?? record.apiModel };
		}
		return { ok: false, error: `provider HTTP ${response.status}` };
	} catch (error) {
		return { ok: false, error: String(error).slice(0, 140) };
	}
}

export type RoutedGeneration = {
	ok: boolean;
	content?: string;
	model?: string;
	provider?: ModelProvider;
	decision: RoutingDecision;
	attempts: { modelId: string; ok: boolean; latencyMs: number; error?: string }[];
};

/** Route a generation across the eligible chain with fallback + telemetry. */
export async function generateWithRouting(
	platform: Platform | undefined,
	system: string,
	user: string,
	taskClass = 'post.draft'
): Promise<RoutedGeneration> {
	const records = await loadRegistry(platform);
	const usage = await loadUsage(platform);
	const decision = selectModel(records, usage, taskClass, ['text']);
	const attempts: RoutedGeneration['attempts'] = [];

	for (const candidate of decision.ranked.slice(0, 2)) {
		const record = records.find((m) => m.id === candidate.id);
		if (!record) continue;
		const startedAt = Date.now();
		const result = await callModel(record, system, user);
		const latencyMs = Date.now() - startedAt;
		attempts.push({ modelId: record.id, ok: result.ok, latencyMs, error: result.error });
		await recordOutcome(platform, record.id, { ok: result.ok, latencyMs });
		if (result.ok) {
			return {
				ok: true,
				content: result.content,
				model: result.model ?? record.apiModel,
				provider: record.provider,
				decision: { ...decision, chosen: record.id },
				attempts
			};
		}
	}

	return { ok: false, decision, attempts };
}

import { convex } from '$lib/server/convex';
import { deleteKey, getJson, listKeys, putJson } from '$lib/server/r2';

/**
 * Convex mirror for workspace snapshots.
 *
 * R2 is the primary store and never depends on Convex. When the Convex
 * deployment is reachable the same snapshot is also pushed to sync:pushState.
 * If Convex is over its free-plan limits (or otherwise unreachable) the
 * snapshot is durably queued in R2 and retried by /api/cron/dispatch, so the
 * mirror catches up automatically once the deployment comes back.
 */

const PREFIX = 'convex/outbox/';
const BASE_DELAY_MS = 15 * 60_000;
const MAX_DELAY_MS = 6 * 60 * 60_000;

type PendingSnapshot = {
	slug: string;
	state: unknown;
	updatedBy: string;
	updatedAt: number;
	attempts: number;
	nextAt: number;
	lastError: string | null;
};

function key(slug: string): string {
	return `${PREFIX}${slug.replace(/[^a-z0-9-]/gi, '')}.json`;
}

function delayFor(attempts: number): number {
	return Math.min(MAX_DELAY_MS, BASE_DELAY_MS * 2 ** Math.max(0, attempts - 1));
}

export async function mirrorWorkspaceState(
	platform: App.Platform | undefined,
	slug: string,
	state: unknown,
	updatedBy: string
): Promise<'synced' | 'queued' | 'skipped'> {
	const api = convex();
	if (!api) return 'skipped';
	try {
		await api.mutation('sync:pushState', { slug, state, updatedBy });
		await deleteKey(platform, key(slug));
		return 'synced';
	} catch (error) {
		const now = Date.now();
		await putJson(platform, key(slug), {
			slug,
			state,
			updatedBy,
			updatedAt: now,
			attempts: 0,
			nextAt: now + delayFor(1),
			lastError: error instanceof Error ? error.message.slice(0, 300) : String(error).slice(0, 300)
		} satisfies PendingSnapshot);
		return 'queued';
	}
}

export async function drainConvexOutbox(platform: App.Platform | undefined, limit = 5) {
	const api = convex();
	if (!api) return { configured: false, processed: 0, synced: 0, failed: 0, remaining: 0 };
	const keys = await listKeys(platform, PREFIX);
	const now = Date.now();
	let processed = 0;
	let synced = 0;
	let failed = 0;

	for (const keyName of keys) {
		if (processed >= limit) break;
		const pending = await getJson<PendingSnapshot>(platform, keyName);
		if (!pending) {
			await deleteKey(platform, keyName);
			continue;
		}
		if (pending.nextAt > now) continue;
		processed += 1;
		try {
			await api.mutation('sync:pushState', { slug: pending.slug, state: pending.state, updatedBy: pending.updatedBy });
			await deleteKey(platform, keyName);
			synced += 1;
		} catch (error) {
			const attempts = pending.attempts + 1;
			await putJson(platform, keyName, {
				...pending,
				attempts,
				nextAt: Date.now() + delayFor(attempts),
				lastError: error instanceof Error ? error.message.slice(0, 300) : String(error).slice(0, 300)
			} satisfies PendingSnapshot);
			failed += 1;
		}
	}

	return { configured: true, processed, synced, failed, remaining: Math.max(0, keys.length - synced) };
}

export async function convexOutboxStatus(platform: App.Platform | undefined) {
	const records = await Promise.all(
		(await listKeys(platform, PREFIX)).map((keyName) => getJson<PendingSnapshot>(platform, keyName))
	);
	return {
		configured: Boolean(convex()),
		queued: records.filter(Boolean).length,
		oldest: records.reduce<number | null>((oldest, record) => {
			if (!record) return oldest;
			return oldest === null || record.updatedAt < oldest ? record.updatedAt : oldest;
		}, null)
	};
}

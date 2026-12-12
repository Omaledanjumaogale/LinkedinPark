import type { RequestEvent } from '@sveltejs/kit';
import * as env from '$app/env/private';

/**
 * R2 is the durable data plane for LinkedIn connection state, discovered
 * Company Pages, publication records, the scheduling outbox and daily quota
 * markers. It is available on Cloudflare Pages through the
 * `linkedinpark_state` binding. Local development falls back to an in-process
 * map so the flow can be exercised without Wrangler.
 */

type Platform = RequestEvent['platform'];

const memory = new Map<string, string>();

function bucket(platform: Platform): R2Bucket | null {
	// Kit3 adapter-cloudflare does not populate event.platform; the binding
	// arrives through the init env ($app/env/private). Platform kept as a
	// dev-only fallback.
	return (env.linkedinpark_state as unknown as R2Bucket | undefined) ?? platform?.env?.linkedinpark_state ?? null;
}

export function durableStoreAvailable(platform: Platform): boolean {
	return Boolean(bucket(platform));
}

export async function getJson<T>(platform: Platform, key: string): Promise<T | null> {
	const store = bucket(platform);
	if (!store) {
		const raw = memory.get(key);
		if (!raw) return null;
		try {
			return JSON.parse(raw) as T;
		} catch {
			return null;
		}
	}
	const object = await store.get(key);
	if (!object) return null;
	try {
		return (await object.json()) as T;
	} catch {
		return null;
	}
}

export async function putJson(platform: Platform, key: string, value: unknown): Promise<void> {
	const body = JSON.stringify(value);
	const store = bucket(platform);
	if (!store) {
		memory.set(key, body);
		return;
	}
	await store.put(key, body, {
		httpMetadata: { contentType: 'application/json; charset=utf-8' },
		customMetadata: { updatedAt: String(Date.now()) }
	});
}

/**
 * Create-only write. Returns false when the key already exists. R2 enforces
 * this with an If-None-Match-style precondition, so two concurrent payment
 * webhooks cannot both win the same idempotency key.
 */
export async function putJsonIfAbsent(platform: Platform, key: string, value: unknown): Promise<boolean> {
	const body = JSON.stringify(value);
	const store = bucket(platform);
	if (!store) {
		if (memory.has(key)) return false;
		memory.set(key, body);
		return true;
	}
	const created = await store.put(key, body, {
		httpMetadata: { contentType: 'application/json; charset=utf-8' },
		customMetadata: { updatedAt: String(Date.now()) },
		onlyIf: { etagDoesNotMatch: '*' }
	});
	return created !== null;
}

export async function deleteKey(platform: Platform, key: string): Promise<void> {
	const store = bucket(platform);
	if (!store) {
		memory.delete(key);
		return;
	}
	await store.delete(key);
}

export async function listKeys(platform: Platform, prefix: string, limit = 1000): Promise<string[]> {
	const store = bucket(platform);
	if (!store) {
		return Array.from(memory.keys()).filter((key) => key.startsWith(prefix));
	}
	const listing = await store.list({ prefix, limit });
	return listing.objects.map((object) => object.key);
}

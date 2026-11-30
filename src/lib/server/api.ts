import type { Cookies } from '@sveltejs/kit';
import { json } from '$lib/server/http';
import { resolveActor, type Actor, type ActorFailure } from '$lib/server/auth';

/** Shared request guards for LinkedIn routes. */

export async function actorOrResponse(cookies: Cookies): Promise<{ actor: Actor } | { response: Response }> {
	const result = await resolveActor(cookies);
	if ('actor' in result) return result;
	const failure: ActorFailure = result;
	return {
		response: json({ ok: false, error: failure.error, code: failure.code, requiresAuth: failure.status === 401 }, failure.status)
	};
}

export function requireSameOrigin(request: Request, url: URL): Response | null {
	const origin = request.headers.get('origin');
	if (!origin) return null; // same-origin fetch may omit Origin for GET; POSTs include it
	if (origin === url.origin) return null;
	return json({ ok: false, error: 'Cross-origin request rejected.', code: 'origin_mismatch' }, 403);
}

const buckets = new Map<string, { count: number; resetAt: number }>();

export function rateLimit(key: string, limit: number, windowMs: number): Response | null {
	const now = Date.now();
	const bucket = buckets.get(key);
	if (!bucket || bucket.resetAt <= now) {
		buckets.set(key, { count: 1, resetAt: now + windowMs });
		return null;
	}
	if (bucket.count >= limit) {
		const retry = Math.ceil((bucket.resetAt - now) / 1000);
		return new Response(JSON.stringify({ ok: false, error: `Too many requests. Try again in ${retry}s.`, code: 'rate_limited' }), {
			status: 429,
			headers: { 'content-type': 'application/json', 'retry-after': String(retry) }
		});
	}
	bucket.count += 1;
	return null;
}

export async function readJsonBody<T>(request: Request): Promise<{ data: T } | { response: Response }> {
	const type = request.headers.get('content-type') ?? '';
	if (!type.includes('application/json')) {
		return { response: json({ ok: false, error: 'Expected an application/json body.', code: 'invalid_content_type' }, 415) };
	}
	try {
		return { data: (await request.json()) as T };
	} catch {
		return { response: json({ ok: false, error: 'Invalid JSON body.', code: 'invalid_json' }, 400) };
	}
}

export { permalinkFor } from '$lib/linkedin-rules';

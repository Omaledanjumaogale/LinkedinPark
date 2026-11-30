import type { Cookies } from '@sveltejs/kit';
import { serverEnv } from '$lib/server/env';
import { convex } from '$lib/server/convex';
import { hashToken, USER_COOKIE } from '$lib/server/session';

/**
 * Resolve the acting identity for LinkedIn writes.
 *
 * Production: the `lp_session` cookie is validated against the Convex
 * `sessions` table and the Convex `users._id` becomes the immutable Composio
 * user id. Demo mode (PUBLIC_DEMO_MODE=true) additionally accepts the signed
 * `lp_demo` cookie issued by /api/auth/demo, so the integration can be
 * exercised while the Convex deployment is over its free-plan limits. The
 * demo path is disabled the moment demo mode is off.
 */

export const DEMO_COOKIE = 'lp_demo';

export type Actor = {
	/** Stable storage key, e.g. `user:abc123` or `demo:uuid`. */
	key: string;
	/** Immutable identity handed to Composio as userId. */
	userId: string;
	email: string;
	name: string;
	demo: boolean;
};

export type ActorFailure = { error: string; code: string; status: number };

export function actorSlug(actor: Actor): string {
	return actor.key.replace(/[^a-zA-Z0-9_-]/g, '_');
}

function demoSignature(id: string): Promise<string> {
	return hashToken(`demo:${id}`);
}

export async function issueDemoActor(cookies: Cookies, secure: boolean): Promise<Actor> {
	const existing = cookies.get(DEMO_COOKIE);
	let id = '';
	if (existing) {
		const [candidate, signature] = existing.split('.');
		if (candidate && signature && (await demoSignature(candidate)) === signature) id = candidate;
	}
	if (!id) id = crypto.randomUUID();
	const signature = await demoSignature(id);
	cookies.set(DEMO_COOKIE, `${id}.${signature}`, {
		httpOnly: true,
		sameSite: 'lax',
		secure,
		path: '/',
		maxAge: 60 * 60 * 24 * 30
	});
	return {
		key: `demo:${id}`,
		userId: `demo-${id}`,
		email: 'demo@linkedinpark.local',
		name: 'Demo workspace',
		demo: true
	};
}

async function readDemoActor(cookies: Cookies): Promise<Actor | null> {
	if (!serverEnv.demoMode) return null;
	const raw = cookies.get(DEMO_COOKIE);
	if (!raw) return null;
	const [id, signature] = raw.split('.');
	if (!id || !signature) return null;
	if ((await demoSignature(id)) !== signature) return null;
	return {
		key: `demo:${id}`,
		userId: `demo-${id}`,
		email: 'demo@linkedinpark.local',
		name: 'Demo workspace',
		demo: true
	};
}

export async function resolveActor(cookies: Cookies): Promise<{ actor: Actor } | ActorFailure> {
	const token = cookies.get(USER_COOKIE);
	if (token) {
		const api = convex();
		if (!api) {
			return {
				error: 'Sign-in is temporarily unavailable because the Convex backend is offline. Try again once it is restored.',
				code: 'session_backend_offline',
				status: 503
			};
		}
		try {
			const user = (await api.query('oauth:sessionUser' as never, { tokenHash: await hashToken(token) } as never)) as
				| { _id: string; email: string; name?: string }
				| null;
			if (user?._id) {
				return {
					actor: {
						key: `user:${user._id}`,
						userId: user._id,
						email: user.email,
						name: user.name || user.email,
						demo: false
					}
				};
			}
		} catch {
			return {
				error: 'Your session could not be verified because the Convex backend is offline. Try again shortly.',
				code: 'session_backend_offline',
				status: 503
			};
		}
	}

	const demo = await readDemoActor(cookies);
	if (demo) return { actor: demo };

	return {
		error: 'Sign in to connect LinkedIn. In demo mode, open /login and choose “Enter the demo workspace”.',
		code: 'sign_in_required',
		status: 401
	};
}
